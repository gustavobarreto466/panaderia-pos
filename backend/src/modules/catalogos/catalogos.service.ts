import { getDb, enTransaccion } from '../../db/database';
import { Producto, ProductoInput } from '../../types';
import { r2, r3, r4 } from '../../utils/decimal';
import { badRequest, conflicto, noEncontrado } from '../../utils/http';

/**
 * Servicio de catalogo de productos.
 * Los precios se almacenan SIEMPRE en USD (moneda base de referencia).
 */

const CAMPOS_PERMITIDOS = [
  'codigo',
  'codigo_barras',
  'descripcion',
  'categoria_id',
  'marca_id',
  'proveedor_id',
  'tipo_venta',
  'unidad_medida',
  'precio_costo_usd',
  'precio_venta_usd',
  'iva_pct',
  'stock_minimo',
  'stock_maximo',
  'acceso_rapido',
  'color',
  'activo',
] as const;

export function listarProductos(filtros: {
  q?: string;
  categoria_id?: number;
  marca_id?: number;
  proveedor_id?: number;
  activo?: number;
  acceso_rapido?: number;
  stock_bajo?: boolean;
  limite?: number;
  offset?: number;
} = {}): Producto[] {
  const db = getDb();
  const where: string[] = [];
  const params: any = {};

  if (filtros.q) {
    where.push('(p.codigo LIKE @q OR p.codigo_barras LIKE @q OR p.descripcion LIKE @q)');
    params.q = `%${filtros.q}%`;
  }
  if (filtros.categoria_id) {
    where.push('p.categoria_id = @categoria_id');
    params.categoria_id = filtros.categoria_id;
  }
  if (filtros.marca_id) {
    where.push('p.marca_id = @marca_id');
    params.marca_id = filtros.marca_id;
  }
  if (filtros.proveedor_id) {
    where.push('p.proveedor_id = @proveedor_id');
    params.proveedor_id = filtros.proveedor_id;
  }
  if (filtros.activo !== undefined) {
    where.push('p.activo = @activo');
    params.activo = filtros.activo;
  }
  if (filtros.acceso_rapido !== undefined) {
    where.push('p.acceso_rapido = @acceso_rapido');
    params.acceso_rapido = filtros.acceso_rapido;
  }
  if (filtros.stock_bajo) {
    where.push('p.stock_actual <= p.stock_minimo AND COALESCE(c.controla_stock, 1) = 1');
  }

  const sql = `
    SELECT p.*, COALESCE(c.controla_stock, 1) AS controla_stock,
           c.nombre AS categoria_nombre, m.nombre AS marca_nombre,
           pr.nombre AS proveedor_nombre
    FROM productos p
    LEFT JOIN categorias  c  ON p.categoria_id  = c.id
    LEFT JOIN marcas      m  ON p.marca_id      = m.id
    LEFT JOIN proveedores pr ON p.proveedor_id  = pr.id
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY p.acceso_rapido DESC, c.nombre, p.descripcion
    LIMIT @limite OFFSET @offset
  `;
  params.limite = filtros.limite ?? 500;
  params.offset = filtros.offset ?? 0;

  return db.prepare(sql).all(params) as Producto[];
}

export function obtenerProducto(id: number): Producto {
  const p = getDb()
    .prepare(
      `SELECT p.*, COALESCE(c.controla_stock, 1) AS controla_stock
       FROM productos p
       LEFT JOIN categorias c ON p.categoria_id = c.id
       WHERE p.id = ?`
    )
    .get(id) as Producto | undefined;
  if (!p) throw noEncontrado(`Producto ${id} no encontrado`);
  return p;
}

/** Limpia un codigo de barras: vacio o solo espacios equivale a "sin codigo". */
export function normalizarCodigoBarras(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const limpio = String(valor).trim();
  return limpio ? limpio : null;
}

/** Verifica que el codigo de barras no este asignado a otro producto. */
function asegurarCodigoBarrasUnico(codigo: string | null, exceptoId?: number): void {
  if (!codigo) return;
  const db = getDb();
  const fila = (
    exceptoId === undefined
      ? db
          .prepare('SELECT id, descripcion FROM productos WHERE codigo_barras = ? COLLATE NOCASE')
          .get(codigo)
      : db
          .prepare(
            'SELECT id, descripcion FROM productos WHERE codigo_barras = ? COLLATE NOCASE AND id <> ?'
          )
          .get(codigo, exceptoId)
  ) as { id: number; descripcion: string } | undefined;

  if (fila) {
    throw conflicto(
      `El codigo de barras "${codigo}" ya esta asignado al producto "${fila.descripcion}"`
    );
  }
}

/** Busca un producto activo por su codigo de barras exacto. */
export function buscarProductoPorCodigoBarras(codigo: string): Producto {
  const limpio = normalizarCodigoBarras(codigo);
  if (!limpio) throw badRequest('Ingrese un codigo de barras');

  const p = getDb()
    .prepare(
      `SELECT p.*, COALESCE(c.controla_stock, 1) AS controla_stock,
              c.nombre AS categoria_nombre
       FROM productos p
       LEFT JOIN categorias c ON p.categoria_id = c.id
       WHERE p.codigo_barras = ? COLLATE NOCASE`
    )
    .get(limpio) as Producto | undefined;

  if (!p) throw noEncontrado(`No hay un producto con el codigo de barras "${limpio}"`);
  if (!p.activo) throw conflicto(`El producto "${p.descripcion}" esta inactivo`);
  return p;
}

/** Indica si la categoria del producto lleva control de inventario. */
function categoriaControlaStock(categoriaId: number | null | undefined): boolean {
  if (!categoriaId) return true;
  const fila = getDb()
    .prepare('SELECT controla_stock FROM categorias WHERE id = ?')
    .get(categoriaId) as { controla_stock: number } | undefined;
  return fila ? fila.controla_stock !== 0 : true;
}

/** Genera un codigo interno siguiente si el usuario no lo provee. */
function codigoAuto(): string {
  const db = getDb();
  const fila = db
    .prepare("SELECT valor FROM secuencias WHERE nombre = 'producto'")
    .get() as { valor: number } | undefined;
  const siguiente = (fila?.valor ?? 0) + 1;
  db.prepare(
    `INSERT INTO secuencias (nombre, valor) VALUES ('producto', ?)
     ON CONFLICT(nombre) DO UPDATE SET valor = excluded.valor`
  ).run(siguiente);
  return `SKU-${String(siguiente).padStart(5, '0')}`;
}

export function crearProducto(input: ProductoInput, usuarioId: number | null): Producto {
  const db = getDb();
  const codigo = (input.codigo || '').trim() || codigoAuto();
  const codigoBarras = normalizarCodigoBarras(input.codigo_barras);

  const existente = db.prepare('SELECT id FROM productos WHERE codigo = ?').get(codigo);
  if (existente) throw conflicto(`Ya existe un producto con el codigo "${codigo}"`);
  asegurarCodigoBarrasUnico(codigoBarras);

  let info: { lastInsertRowid: number | bigint };
  try {
    info = db
      .prepare(
        `INSERT INTO productos (
           codigo, codigo_barras, descripcion, categoria_id, marca_id, proveedor_id,
           tipo_venta, unidad_medida, precio_costo_usd, precio_venta_usd,
           iva_pct, stock_actual, stock_minimo, stock_maximo,
           acceso_rapido, color, imagen, activo
         ) VALUES (
           @codigo, @codigo_barras, @descripcion, @categoria_id, @marca_id, @proveedor_id,
           @tipo_venta, @unidad_medida, @precio_costo_usd, @precio_venta_usd,
           @iva_pct, @stock_actual, @stock_minimo, @stock_maximo,
           @acceso_rapido, @color, @imagen, @activo
         )`
      )
      .run({
        codigo,
        codigo_barras: codigoBarras,
        descripcion: input.descripcion.trim(),
        categoria_id: input.categoria_id ?? null,
        marca_id: input.marca_id ?? null,
        proveedor_id: input.proveedor_id ?? null,
        tipo_venta: input.tipo_venta ?? 'unidad',
        unidad_medida: input.unidad_medida ?? (input.tipo_venta === 'peso' ? 'KG' : 'UND'),
        precio_costo_usd: r4(input.precio_costo_usd ?? 0),
        precio_venta_usd: r4(input.precio_venta_usd ?? 0),
        iva_pct: r2(input.iva_pct ?? 16),
        stock_actual: r3(input.stock_actual ?? 0),
        stock_minimo: r3(input.stock_minimo ?? 0),
        stock_maximo: input.stock_maximo ?? null,
        acceso_rapido: input.acceso_rapido ?? 0,
        color: input.color ?? null,
        imagen: null,
        activo: input.activo ?? 1,
      });
  } catch (e: any) {
    if (String(e?.message || '').includes('codigo_barras')) {
      throw conflicto(`El codigo de barras "${codigoBarras}" ya esta asignado a otro producto`);
    }
    throw e;
  }

  const id = Number(info.lastInsertRowid);
  const producto = obtenerProducto(id);

  // Si vino con stock inicial, se registra como entrada de inventario.
  // Las categorias sin control (ej: Panes) no generan movimiento.
  if (producto.stock_actual > 0 && categoriaControlaStock(producto.categoria_id)) {
    db.prepare(
      `INSERT INTO movimientos_inventario
         (producto_id, tipo, cantidad, stock_resultante, costo_unitario_usd,
          precio_venta_usd, proveedor_id, usuario_id, referencia, nota)
       VALUES (?, 'entrada', ?, ?, ?, ?, ?, ?, 'INICIAL', 'Stock inicial del producto')`
    ).run(
      id,
      producto.stock_actual,
      producto.stock_actual,
      producto.precio_costo_usd,
      producto.precio_venta_usd,
      producto.proveedor_id,
      usuarioId
    );
  }

  auditar(usuarioId, 'crear', 'producto', id, null, producto as any);
  return producto;
}

export function actualizarProducto(
  id: number,
  input: Partial<ProductoInput>,
  usuarioId: number | null
): Producto {
  const db = getDb();
  const anterior = obtenerProducto(id);

  const sets: string[] = [];
  const params: any = { id };

  const codigoBarras =
    (input as any).codigo_barras !== undefined
      ? normalizarCodigoBarras((input as any).codigo_barras)
      : undefined;
  if (codigoBarras !== undefined) asegurarCodigoBarrasUnico(codigoBarras, id);

  for (const campo of CAMPOS_PERMITIDOS) {
    if ((input as any)[campo] !== undefined) {
      sets.push(`${campo} = @${campo}`);
      params[campo] =
        campo === 'codigo_barras' ? codigoBarras : (input as any)[campo];
    }
  }
  if (params.precio_costo_usd !== undefined) params.precio_costo_usd = r4(params.precio_costo_usd);
  if (params.precio_venta_usd !== undefined) params.precio_venta_usd = r4(params.precio_venta_usd);
  if (params.iva_pct !== undefined) params.iva_pct = r2(params.iva_pct);
  if (params.stock_minimo !== undefined) params.stock_minimo = r3(params.stock_minimo);

  if (!sets.length) return anterior;

  // El stock NO se actualiza aqui: solo via movimientos de inventario
  // (excepto el stock inicial de creacion).
  delete params.stock_actual;

  try {
    db.prepare(`UPDATE productos SET ${sets.join(', ')} WHERE id = @id`).run(params);
  } catch (e: any) {
    if (String(e?.message || '').includes('codigo_barras')) {
      throw conflicto(
        `El codigo de barras "${codigoBarras}" ya esta asignado a otro producto`
      );
    }
    throw e;
  }

  const actual = obtenerProducto(id);
  auditar(usuarioId, 'actualizar', 'producto', id, anterior as any, actual as any);
  return actual;
}

/**
 * Elimina un producto. Si tiene movimientos historicos se desactiva
 * (borrado logico) para no romper la trazabilidad de las ventas.
 */
export function eliminarProducto(id: number, usuarioId: number | null): { desactivado: boolean } {
  const db = getDb();
  const producto = obtenerProducto(id);

  const usos = db
    .prepare('SELECT COUNT(*) AS n FROM detalle_ventas WHERE producto_id = ?')
    .get(id) as { n: number };

  if (usos.n > 0) {
    db.prepare('UPDATE productos SET activo = 0 WHERE id = ?').run(id);
    auditar(usuarioId, 'desactivar', 'producto', id, producto as any, { activo: 0 });
    return { desactivado: true };
  }

  db.prepare('DELETE FROM movimientos_inventario WHERE producto_id = ?').run(id);
  db.prepare('DELETE FROM productos WHERE id = ?').run(id);
  auditar(usuarioId, 'eliminar', 'producto', id, producto as any, null);
  return { desactivado: false };
}

/** Genera el siguiente numero de ticket para una venta. */
export function siguienteNumeroVenta(anio: number): string {
  const db = getDb();
  const nombre = `venta_${anio}`;
  const fila = db.prepare('SELECT valor FROM secuencias WHERE nombre = ?').get(nombre) as
    | { valor: number }
    | undefined;
  const siguiente = (fila?.valor ?? 0) + 1;
  db.prepare(
    `INSERT INTO secuencias (nombre, valor, anio) VALUES (?, ?, ?)
     ON CONFLICT(nombre) DO UPDATE SET valor = excluded.valor`
  ).run(nombre, siguiente, anio);
  return `V-${anio}-${String(siguiente).padStart(6, '0')}`;
}

/** Registra una accion en la bitacora de auditoria. */
export function auditar(
  usuarioId: number | null,
  accion: string,
  entidad: string,
  entidadId: number | null,
  antes: unknown,
  despues: unknown
): void {
  try {
    const db = getDb();
    const usuario = usuarioId
      ? (db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(usuarioId) as
          | { nombre: string }
          | undefined)
      : undefined;
    db.prepare(
      `INSERT INTO auditoria
        (usuario_id, usuario_nombre, accion, entidad, entidad_id, datos_antes, datos_despues)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      usuarioId,
      usuario?.nombre ?? null,
      accion,
      entidad,
      entidadId,
      antes ? JSON.stringify(antes) : null,
      despues ? JSON.stringify(despues) : null
    );
  } catch (e) {
    console.warn('[auditoria] no se pudo registrar:', e);
  }
}

/** Valida que el margen de ganancia sea razonable (evita errores de carga). */
export function validarMargen(costo: number, venta: number): void {
  if (venta <= 0) throw badRequest('El precio de venta debe ser mayor que cero');
  if (costo > 0 && venta < costo) {
    const margen = ((venta - costo) / costo) * 100;
    if (margen < -50) {
      throw badRequest(
        `Atencion: el precio de venta ($${venta}) esta muy por debajo del costo ($${costo})`
      );
    }
  }
}
