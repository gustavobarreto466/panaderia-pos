import { getDb, enTransaccionConReintentos } from '../../db/database';
import { auditar } from '../catalogos/catalogos.service';
import { emitir } from '../eventos/eventos.service';
import { FilaInventario } from '../../types';
import { r2, r3 } from '../../utils/decimal';
import { badRequest, noEncontrado } from '../../utils/http';

/**
 * Servicio de inventario.
 *
 * REGLA DE ORO: el stock de `productos.stock_actual` NUNCA se modifica
 * directamente desde las rutas. Solo cambia a traves de `registrarMovimiento`
 * (entradas/salidas/ajustes) o del servicio de ventas, y siempre dentro de
 * una transaccion IMMEDIATE. Esto garantiza que las 3 cajas simultaneas
 * no generen existencias negativas ni_NUMERO de venta duplicados.
 */

export interface MovimientoInput {
  producto_id: number;
  tipo: 'entrada' | 'salida' | 'ajuste' | 'merma' | 'devolucion';
  cantidad: number;
  costo_unitario_usd?: number;
  precio_venta_usd?: number;
  proveedor_id?: number | null;
  referencia?: string | null;
  nota?: string | null;
  /** Version esperada del producto (control optimista de concurrencia). */
  version_esperada?: number;
}

/** Lista el inventario con los campos que pide el usuario:
 *  codigo, descripcion, precio costo, precio venta, items existentes,
 *  % IVA / total, valor dolar, proveedor, marca. */
export function listarInventario(filtros: {
  q?: string;
  categoria_id?: number;
  proveedor_id?: number;
  marca_id?: number;
  solo_stock_bajo?: boolean;
  solo_activos?: boolean;
  incluir_sin_control?: boolean;
  limite?: number;
  offset?: number;
} = {}): { filas: FilaInventario[]; total: number } {
  const db = getDb();
  const where: string[] = [];
  const params: any = {};

  if (filtros.q) {
    where.push(
      '(p.codigo LIKE @q OR p.codigo_barras LIKE @q OR p.descripcion LIKE @q OR pr.nombre LIKE @q OR m.nombre LIKE @q)'
    );
    params.q = `%${filtros.q}%`;
  }
  if (filtros.categoria_id) {
    where.push('p.categoria_id = @categoria_id');
    params.categoria_id = filtros.categoria_id;
  }
  if (filtros.proveedor_id) {
    where.push('p.proveedor_id = @proveedor_id');
    params.proveedor_id = filtros.proveedor_id;
  }
  if (filtros.marca_id) {
    where.push('p.marca_id = @marca_id');
    params.marca_id = filtros.marca_id;
  }
  if (filtros.solo_stock_bajo) {
    where.push('p.stock_actual <= p.stock_minimo AND p.activo = 1');
  }
  // Las categorias que no controlan inventario (ej: Panes) se ocultan por
  // defecto del inventario: no tienen existencias reales que mostrar.
  if (!filtros.incluir_sin_control) {
    where.push('COALESCE(c.controla_stock, 1) = 1');
  }
  if (filtros.solo_activos !== false) {
    where.push('p.activo = 1');
  }

  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM productos p
      LEFT JOIN categorias c ON p.categoria_id = c.id
      LEFT JOIN proveedores pr ON p.proveedor_id = pr.id
      LEFT JOIN marcas m ON p.marca_id = m.id ${whereSql}`).get(params) as { n: number }
  ).n;

  const filas = db
    .prepare(
      `SELECT p.id AS producto_id, p.codigo, p.codigo_barras, p.descripcion, p.tipo_venta, p.unidad_medida,
              c.nombre AS categoria, m.nombre AS marca, pr.nombre AS proveedor,
              p.precio_costo_usd, p.precio_venta_usd, p.iva_pct,
              p.stock_actual AS items_existentes, p.stock_minimo, p.stock_maximo,
              (p.stock_actual * p.precio_costo_usd) AS valor_costo_usd,
              (p.stock_actual * p.precio_venta_usd) AS valor_venta_usd,
              COALESCE(c.controla_stock, 1) AS controla_stock,
              CASE WHEN COALESCE(c.controla_stock, 1) = 1 AND p.stock_actual <= p.stock_minimo
                   THEN 1 ELSE 0 END AS stock_bajo,
              p.activo, p.actualizado_en
       FROM productos p
       LEFT JOIN categorias  c  ON p.categoria_id = c.id
       LEFT JOIN marcas      m  ON p.marca_id     = m.id
       LEFT JOIN proveedores pr ON p.proveedor_id = pr.id
       ${whereSql}
       ORDER BY p.activo DESC, c.nombre, p.descripcion
       LIMIT @limite OFFSET @offset`
    )
    .all({ ...params, limite: filtros.limite ?? 500, offset: filtros.offset ?? 0 }) as any[];

  // Corregimos el nombre de columna en la vista (alias consistente)
  const corregidas = filas.map((f) => ({
    ...f,
    valor_costo_usd: r2(f.valor_costo_usd ?? 0),
    valor_venta_usd: r2(f.valor_venta_usd ?? 0),
    items_existentes: r3(f.items_existentes ?? 0),
  }));

  return { filas: corregidas as FilaInventario[], total };
}

/**
 * Registra un movimiento de inventario (entrada, salida, ajuste, merma).
 * Todo ocurre en una transaccion IMMEDIATE con verificacion de version.
 */
export function registrarMovimiento(input: MovimientoInput, usuarioId: number | null) {
  if (!Number.isFinite(input.cantidad) || input.cantidad <= 0) {
    throw badRequest('La cantidad debe ser mayor que cero');
  }

  return enTransaccionConReintentos(() => {
    const db = getDb();
    const producto = db
      .prepare('SELECT * FROM productos WHERE id = ?')
      .get(input.producto_id) as any;
    if (!producto) throw noEncontrado(`Producto ${input.producto_id} no encontrado`);

    if (!controlaInventario(db, producto)) {
      throw badRequest(
        `"${producto.descripcion}" pertenece a una categoria que no controla inventario. ` +
          'No se registran entradas, salidas ni ajustes de stock para estos productos.'
      );
    }

    // Control de concurrencia optimista: si otra PC modifico el producto
    // despues de que esta pantalla cargo los datos, avisamos.
    if (
      input.version_esperada !== undefined &&
      input.version_esperada !== null &&
      producto.version !== input.version_esperada
    ) {
      throw badRequest(
        `El producto "${producto.descripcion}" fue modificado por otra caja. Recargue la lista.`
      );
    }

    const esEntrada = input.tipo === 'entrada' || input.tipo === 'devolucion';
    let cantidad = esEntrada ? r3(input.cantidad) : r3(-Math.abs(input.cantidad));

    // Un ajuste fija el stock absoluto en la cantidad indicada.
    if (input.tipo === 'ajuste') {
      cantidad = r3(input.cantidad);
    }

    const stockNuevo = r3(producto.stock_actual + cantidad);
    if (stockNuevo < 0) {
      throw badRequest(
        `Stock insuficiente de "${producto.descripcion}". Disponible: ${producto.stock_actual} ${producto.unidad_medida}`
      );
    }

    const costo = input.costo_unitario_usd ?? producto.precio_costo_usd;

    db.prepare(
      `UPDATE productos
       SET stock_actual = @stock_actual,
           version = version + 1,
           precio_costo_usd = CASE WHEN @es_entrada = 1 AND @costo > 0
                                   THEN @costo ELSE precio_costo_usd END
       WHERE id = @id`
    ).run({
      id: producto.id,
      stock_actual: stockNuevo,
      es_entrada: esEntrada ? 1 : 0,
      costo: r4costo(costo),
    });

    const info = db
      .prepare(
        `INSERT INTO movimientos_inventario
           (producto_id, tipo, cantidad, stock_resultante, costo_unitario_usd,
            precio_venta_usd, proveedor_id, usuario_id, referencia, nota)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        producto.id,
        input.tipo,
        cantidad,
        stockNuevo,
        r4costo(costo),
        producto.precio_venta_usd,
        input.proveedor_id ?? producto.proveedor_id ?? null,
        usuarioId,
        input.referencia ?? null,
        input.nota ?? null
      );

    const movimiento = db
      .prepare('SELECT * FROM movimientos_inventario WHERE id = ?')
      .get(Number(info.lastInsertRowid));

    auditar(usuarioId, 'movimiento_inventario', 'producto', producto.id, {
      stock_actual: producto.stock_actual,
    }, movimiento as any);

    // Sincronizacion en tiempo real hacia las otras PCs
    emitir(
      'stock.actualizado',
      {
        producto_id: producto.id,
        codigo: producto.codigo,
        descripcion: producto.descripcion,
        stock_actual: stockNuevo,
        stock_minimo: producto.stock_minimo,
        version: producto.version + 1,
        movimiento: input.tipo,
      },
      `usuario:${usuarioId}`
    );

    return movimiento;
  });
}

/** Historial de movimientos con filtros. */
export function listarMovimientos(filtros: {
  producto_id?: number;
  tipo?: string;
  desde?: string;
  hasta?: string;
  usuario_id?: number;
  limite?: number;
  offset?: number;
} = {}) {
  const db = getDb();
  const where: string[] = [];
  const params: any = {};

  if (filtros.producto_id) {
    where.push('m.producto_id = @producto_id');
    params.producto_id = filtros.producto_id;
  }
  if (filtros.tipo) {
    where.push('m.tipo = @tipo');
    params.tipo = filtros.tipo;
  }
  if (filtros.desde) {
    where.push('m.creado_en >= @desde');
    params.desde = filtros.desde;
  }
  if (filtros.hasta) {
    where.push('m.creado_en <= @hasta');
    params.hasta = filtros.hasta;
  }
  if (filtros.usuario_id) {
    where.push('m.usuario_id = @usuario_id');
    params.usuario_id = filtros.usuario_id;
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM movimientos_inventario m ${whereSql}`).get(params) as {
      n: number;
    }
  ).n;

  const filas = db
    .prepare(
      `SELECT m.*, p.codigo, p.descripcion, u.nombre AS usuario_nombre,
              pr.nombre AS proveedor_nombre
       FROM movimientos_inventario m
       LEFT JOIN productos p  ON m.producto_id = p.id
       LEFT JOIN usuarios u   ON m.usuario_id = u.id
       LEFT JOIN proveedores pr ON m.proveedor_id = pr.id
       ${whereSql}
       ORDER BY m.id DESC
       LIMIT @limite OFFSET @offset`
    )
    .all({ ...params, limite: filtros.limite ?? 200, offset: filtros.offset ?? 0 });

  return { filas, total };
}

/** Productos por debajo del stock minimo (solo categorias que controlan inventario). */
export function alertasStock(): FilaInventario[] {
  const db = getDb();
  return db
    .prepare(
      `SELECT p.id AS producto_id, p.codigo, p.codigo_barras, p.descripcion, p.tipo_venta, p.unidad_medida,
              c.nombre AS categoria, m.nombre AS marca, pr.nombre AS proveedor,
              p.precio_costo_usd, p.precio_venta_usd, p.iva_pct,
              p.stock_actual AS items_existentes, p.stock_minimo, p.stock_maximo,
              (p.stock_actual * p.precio_costo_usd) AS valor_costo_usd,
              (p.stock_actual * p.precio_venta_usd) AS valor_venta_usd,
              1 AS stock_bajo, 1 AS controla_stock, p.activo, p.actualizado_en
       FROM productos p
       LEFT JOIN categorias  c  ON p.categoria_id = c.id
       LEFT JOIN marcas      m  ON p.marca_id     = m.id
       LEFT JOIN proveedores pr ON p.proveedor_id = pr.id
       WHERE p.activo = 1 AND p.stock_actual <= p.stock_minimo
         AND COALESCE(c.controla_stock, 1) = 1
       ORDER BY (p.stock_actual - p.stock_minimo) ASC, p.descripcion`
    )
    .all() as FilaInventario[];
}

/** Totales del inventario para el panel (excluye categorias sin control). */
export function valorInventario() {
  const db = getDb();
  const fila = db
    .prepare(
      `SELECT COUNT(*) AS productos,
              COALESCE(SUM(p.stock_actual), 0) AS unidades,
              COALESCE(SUM(p.stock_actual * p.precio_costo_usd), 0) AS valor_costo_usd,
              COALESCE(SUM(p.stock_actual * p.precio_venta_usd), 0) AS valor_venta_usd
       FROM productos p
       LEFT JOIN categorias c ON p.categoria_id = c.id
       WHERE p.activo = 1 AND COALESCE(c.controla_stock, 1) = 1`
    )
    .get() as any;

  const alertas = db
    .prepare(
      `SELECT COUNT(*) AS n FROM productos p
       LEFT JOIN categorias c ON p.categoria_id = c.id
       WHERE p.activo = 1 AND p.stock_actual <= p.stock_minimo
         AND COALESCE(c.controla_stock, 1) = 1`
    )
    .get() as { n: number };

  return {
    productos: fila.productos,
    unidades: r3(fila.unidades),
    valor_costo_usd: r2(fila.valor_costo_usd),
    valor_venta_usd: r2(fila.valor_venta_usd),
    margen_potencial_usd: r2(fila.valor_venta_usd - fila.valor_costo_usd),
    alertas: alertas.n,
  };
}

/**
 * Aplica el descuento de stock de una venta. Se usa DENTRO de la transaccion
 * de la venta, por eso recibe la conexion y no abre la suya propia.
 */
export function descontarStock(
  db: any,
  productoId: number,
  cantidad: number,
  ventaId: number | null,
  usuarioId: number | null,
  tipo: 'venta' | 'anulacion' | 'devolucion' = 'venta'
): void {
  const producto = db.prepare('SELECT * FROM productos WHERE id = ?').get(productoId) as any;
  if (!producto) throw noEncontrado(`Producto ${productoId} no encontrado`);

  // Categorias sin control (ej: Panes): no se valida, no se descuenta y no se
  // genera movimiento. La anulacion tampoco devuelve nada porque nunca se resto.
  if (!controlaInventario(db, producto)) return;

  const signo = tipo === 'anulacion' ? 1 : -1;
  const delta = r3(cantidad * signo);
  const stockNuevo = r3(producto.stock_actual + delta);

  if (stockNuevo < 0) {
    throw badRequest(
      `Stock insuficiente de "${producto.descripcion}". Disponible: ${producto.stock_actual} ${producto.unidad_medida}`
    );
  }

  db.prepare(
    `UPDATE productos SET stock_actual = ?, version = version + 1 WHERE id = ?`
  ).run(stockNuevo, productoId);

  db.prepare(
    `INSERT INTO movimientos_inventario
       (producto_id, tipo, cantidad, stock_resultante, costo_unitario_usd,
        precio_venta_usd, proveedor_id, usuario_id, venta_id, referencia, nota)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    productoId,
    tipo,
    delta,
    stockNuevo,
    producto.precio_costo_usd,
    producto.precio_venta_usd,
    producto.proveedor_id,
    usuarioId,
    ventaId,
    ventaId ? `VENTA-${ventaId}` : null,
    tipo === 'anulacion' ? 'Anulacion de venta: se devuelve el stock' : null
  );
}

/**
 * Indica si el producto lleva control de inventario segun su categoria.
 * Si no tiene categoria (o la categoria ya no existe), se controla por defecto.
 */
export function controlaInventario(
  db: any,
  producto: { categoria_id?: number | null }
): boolean {
  if (!producto?.categoria_id) return true;
  const fila = db
    .prepare('SELECT controla_stock FROM categorias WHERE id = ?')
    .get(producto.categoria_id) as { controla_stock: number } | undefined;
  return fila ? fila.controla_stock !== 0 : true;
}

function r4costo(v: number): number {
  return Math.round((v + Number.EPSILON) * 10000) / 10000;
}
