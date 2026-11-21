import { getDb, enTransaccionConReintentos } from '../../db/database';
import { auditar, siguienteNumeroVenta } from '../catalogos/catalogos.service';
import { descontarStock } from '../inventario/inventario.service';
import { emitir } from '../eventos/eventos.service';
import { tasaVigente, getConfig } from '../moneda/moneda.service';
import {
  buscarClientePorCedula,
  nombreParaFactura,
  normalizarCedula,
  obtenerCliente,
} from '../clientes/clientes.service';
import { DetalleVenta, LineaVentaInput, Pago, PagoInput, Venta, VentaInput } from '../../types';
import { r2, r4 } from '../../utils/decimal';
import { badRequest, conflicto, noEncontrado } from '../../utils/http';
import { ahoraUtc, utcALocal } from '../../utils/fechas';

/**
 * Servicio de VENTAS (punto de venta).
 *
 * Garantias de concurrencia para 3 cajas simultaneas:
 *  1. La venta completa (cabecera + detalle + pagos + stock + auditoria) se
 *     ejecuta dentro de UNA transaccion IMMEDIATE: es atomica y serializada.
 *  2. `idempotency_key`: si el cliente reintenta el mismo envío (doble clic,
 *     caida de red), la BD devuelve la venta ya creada en vez de duplicarla.
 *  3. El numero de ticket se genera dentro de la transaccion (tabla
 *     `secuencias`), por lo que nunca se repite.
 *  4. El stock se descuenta con la version del producto validada, de modo que
 *     dos cajas vendiendo el ultimo pan no produzcan existencias negativas.
 */

export interface VentaCreada {
  venta: Venta;
  detalle: DetalleVenta[];
  pagos: Pago[];
}

/** ID visible de factura: empieza en 0 y acompana al id interno (1, 2, 3...). */
function facturaIdDe(id: number): number {
  return Math.max(Number(id) - 1, 0);
}

function conFacturaId<T extends { id: number }>(venta: T): T & { factura_id: number } {
  return { ...venta, factura_id: facturaIdDe(venta.id) };
}

/** Interpreta `q` como ID visible de factura; null si debe buscarse como texto. */
function parseFacturaId(q?: string): number | null {
  const texto = q?.trim();
  if (!texto || !/^#?\d+$/.test(texto)) return null;
  const numero = Number(texto.replace('#', ''));
  // Hasta 6 digitos se considera ID; numeros mas largos pueden ser una cedula.
  if (!texto.startsWith('#') && String(numero).length > 6) return null;
  return numero;
}

/**
 * Crea una venta.
 * @param input        datos de la venta
 * @param usuarioId    cajero que registra
 */
export function crearVenta(input: VentaInput, usuarioId: number, terminal?: string | null): VentaCreada {
  if (!input.productos?.length) {
    throw badRequest('La venta debe incluir al menos un producto');
  }
  if (!input.pagos?.length) {
    throw badRequest('Debe registrar al menos una forma de pago');
  }

  // --- Idempotencia: si ya existe una venta con esta clave, la devolvemos ---
  if (input.idempotency_key) {
    const previa = getDb()
      .prepare('SELECT id FROM ventas WHERE idempotency_key = ?')
      .get(input.idempotency_key) as { id: number } | undefined;
    if (previa) {
      return obtenerVentaCompleta(previa.id);
    }
  }

  const resultado = enTransaccionConReintentos(() => {
    const db = getDb();

    // --- Tasa de cambio snapshot ---
    const tasa = input.tasa_cambio ?? tasaVigente().usd_ves;
    if (!tasa || tasa <= 0) throw badRequest('No hay una tasa de cambio valida configurada');

    // --- Calculo de lineas ---
    const lineas: any[] = [];
    let subtotalUsd = 0;
    let descuentoUsd = 0;
    let impuestoUsd = 0;
    let costoTotalUsd = 0;

    for (const linea of input.productos) {
      const producto = db
        .prepare('SELECT * FROM productos WHERE id = ?')
        .get(linea.producto_id) as any;

      if (!producto) throw noEncontrado(`Producto ${linea.producto_id} no encontrado`);
      if (!producto.activo) throw badRequest(`El producto "${producto.descripcion}" esta inactivo`);

      const cantidad = Number(linea.cantidad);
      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        throw badRequest(`Cantidad invalida para "${producto.descripcion}"`);
      }
      // Maximo 6 decimales para peso; 3 decimales para unidades
      const cant = r4(cantidad);

      const precioLista = producto.precio_venta_usd;
      const descPct = Math.min(Math.max(linea.descuento_pct ?? 0, 0), 100);
      const precioUnitario = linea.precio_unitario_usd ?? precioLista;

      const bruto = r4(precioUnitario * cant);
      const descLinea = r4(bruto * (descPct / 100));

      // Base imponible. Si el catalogo ya incluye IVA (PRECIOS_INCLUYEN_IVA=1)
      // el precio de venta es el precio final al publico y el impuesto se
      // desglosa de el; si no, el IVA se suma al cobrar.
      const preciosIncluyenIva = getConfig('PRECIOS_INCLUYEN_IVA', '1') === '1';
      const factorIva = preciosIncluyenIva && producto.iva_pct > 0 ? 1 + producto.iva_pct / 100 : 1;
      const baseBruta = r4(bruto / factorIva);
      const descBase = r4(descLinea / factorIva);
      const base = r4(baseBruta - descBase);
      const iva = r2(base * (producto.iva_pct / 100));
      const total = r2(base + iva);

      const costoUnit = producto.precio_costo_usd;
      const totalCosto = r4(costoUnit * cant);

      subtotalUsd = r4(subtotalUsd + baseBruta);
      descuentoUsd = r4(descuentoUsd + descBase);
      impuestoUsd = r2(impuestoUsd + iva);
      costoTotalUsd = r4(costoTotalUsd + totalCosto);

      lineas.push({
        producto_id: producto.id,
        codigo: producto.codigo,
        descripcion: producto.descripcion,
        tipo_venta: producto.tipo_venta,
        cantidad: cant,
        precio_unitario_usd: r4(precioUnitario),
        precio_lista_usd: r4(precioLista),
        descuento_pct: descPct,
        descuento_usd: descLinea,
        iva_pct: producto.iva_pct,
        base_imponible_usd: base,
        impuesto_usd: iva,
        total_usd: total,
        subtotal_ves: r2(base * tasa),
        impuesto_ves: r2(iva * tasa),
        total_ves: r2(total * tasa),
        costo_unitario_usd: r4(costoUnit),
        total_costo_usd: totalCosto,
      });
    }

    const totalUsd = r2(subtotalUsd - descuentoUsd + impuestoUsd);

    // --- Validacion de pagos ---
    const pagos = input.pagos.map((p) => calcularPago(p, totalUsd, tasa));
    const pagadoUsd = r2(pagos.reduce((a, p) => a + p.monto_usd, 0));
    const pagadoVes = r2(pagos.reduce((a, p) => a + p.monto_ves, 0));

    if (pagadoUsd + 0.01 < totalUsd) {
      throw badRequest(
        `El monto pagado ($${pagadoUsd.toFixed(2)}) es menor al total de la venta ($${totalUsd.toFixed(2)}). ` +
          'Verifique el monto o recargue la pagina (Ctrl+F5) para actualizar precios e IVA.'
      );
    }
    // Se tolera un exceso de hasta 1 centimo por redondeo
    if (pagadoVes + 0.5 < r2(totalUsd * tasa)) {
      throw badRequest(
        `El monto pagado en ${'Bs.'} (${pagadoVes.toFixed(2)}) es menor al total (${r2(totalUsd * tasa).toFixed(2)}). ` +
          'Verifique el monto o recargue la pagina (Ctrl+F5) para actualizar precios e IVA.'
      );
    }

    // --- Cliente de la factura ---
    let clienteId: number | null = input.cliente_id ?? null;
    let clienteNombre = (input.cliente || 'P/consumidor').trim() || 'P/consumidor';
    let documento = input.documento?.trim() || null;

    if (clienteId) {
      const cliente = obtenerCliente(clienteId);
      if (!cliente.activo) throw badRequest('El cliente seleccionado esta inactivo');
      clienteNombre = nombreParaFactura(cliente);
      documento = cliente.cedula;
    } else if (documento) {
      // Compatibilidad: si llega la cedula sin cliente_id, se busca en el registro.
      const cliente = buscarClientePorCedula(documento);
      documento = cliente?.cedula ?? normalizarCedula(documento);
      if (cliente) {
        if (!cliente.activo) throw badRequest('El cliente seleccionado esta inactivo');
        clienteId = cliente.id;
        clienteNombre = nombreParaFactura(cliente);
      }
    }

    // --- Cabecera ---
    const anio = new Date().getFullYear();
    const numero = siguienteNumeroVenta(anio);

    const info = db
      .prepare(
        `INSERT INTO ventas (
           numero, caja_id, usuario_id, terminal_id, cliente_id, cliente, documento, fecha,
           subtotal_usd, descuento_usd, impuesto_usd, total_usd, costo_total_usd,
           tasa_cambio, subtotal_ves, descuento_ves, impuesto_ves, total_ves,
           estado, idempotency_key, observaciones
         ) VALUES (
           @numero, @caja_id, @usuario_id, @terminal_id, @cliente_id, @cliente, @documento, @fecha,
           @subtotal_usd, @descuento_usd, @impuesto_usd, @total_usd, @costo_total_usd,
           @tasa_cambio, @subtotal_ves, @descuento_ves, @impuesto_ves, @total_ves,
           'completada', @idempotency_key, @observaciones
         )`
      )
      .run({
        numero,
        caja_id: input.caja_id ?? null,
        usuario_id: usuarioId,
        terminal_id: input.terminal_id ?? null,
        cliente_id: clienteId,
        cliente: clienteNombre,
        documento,
        fecha: ahoraUtc(),
        subtotal_usd: subtotalUsd,
        descuento_usd: descuentoUsd,
        impuesto_usd: impuestoUsd,
        total_usd: totalUsd,
        costo_total_usd: costoTotalUsd,
        tasa_cambio: tasa,
        subtotal_ves: r2((subtotalUsd - descuentoUsd) * tasa),
        descuento_ves: r2(descuentoUsd * tasa),
        impuesto_ves: r2(impuestoUsd * tasa),
        total_ves: r2(totalUsd * tasa),
        idempotency_key: input.idempotency_key ?? null,
        observaciones: input.observaciones ?? null,
      });

    const ventaId = Number(info.lastInsertRowid);

    // --- Detalle ---
    const stmtDetalle = db.prepare(
      `INSERT INTO detalle_ventas (
         venta_id, producto_id, codigo, descripcion, tipo_venta, cantidad,
         precio_unitario_usd, precio_lista_usd, descuento_pct, descuento_usd,
         iva_pct, base_imponible_usd, impuesto_usd, total_usd,
         subtotal_ves, impuesto_ves, total_ves, costo_unitario_usd, total_costo_usd
       ) VALUES (
         @venta_id, @producto_id, @codigo, @descripcion, @tipo_venta, @cantidad,
         @precio_unitario_usd, @precio_lista_usd, @descuento_pct, @descuento_usd,
         @iva_pct, @base_imponible_usd, @impuesto_usd, @total_usd,
         @subtotal_ves, @impuesto_ves, @total_ves, @costo_unitario_usd, @total_costo_usd
       )`
    );
    for (const l of lineas) {
      stmtDetalle.run({ ...l, venta_id: ventaId });
      // Stock: se descuenta aqui, dentro de la misma transaccion
      descontarStock(db, l.producto_id, l.cantidad, ventaId, usuarioId, 'venta');
    }

    // --- Pagos ---
    const stmtPago = db.prepare(
      `INSERT INTO pagos_venta
         (venta_id, metodo, monto_usd, monto_ves, recibido_usd, recibido_ves,
          vuelto_usd, vuelto_ves, referencia)
       VALUES (@venta_id, @metodo, @monto_usd, @monto_ves, @recibido_usd, @recibido_ves,
               @vuelto_usd, @vuelto_ves, @referencia)`
    );
    for (const p of pagos) {
      stmtPago.run({ ...p, venta_id: ventaId });
    }

    // --- Movimiento de caja (si el efectivo entra a la caja abierta) ---
    const efectivo = pagos.find((p) => p.metodo === 'efectivo');
    if (efectivo && input.caja_id) {
      db.prepare(
        `INSERT INTO movimientos_caja (caja_id, tipo, monto_usd, monto_ves, concepto, usuario_id)
         VALUES (?, 'venta', ?, ?, ?, ?)`
      ).run(input.caja_id, efectivo.monto_usd, efectivo.monto_ves, `Venta ${numero}`, usuarioId);
    }

    auditar(usuarioId, 'crear', 'venta', ventaId, null, { numero, total_usd: totalUsd, total_ves: r2(totalUsd * tasa) });

    const venta = conFacturaId(db.prepare('SELECT * FROM ventas WHERE id = ?').get(ventaId) as Venta);
    const detalle = db.prepare('SELECT * FROM detalle_ventas WHERE venta_id = ?').all(ventaId) as DetalleVenta[];
    const pagosFilas = db.prepare('SELECT * FROM pagos_venta WHERE venta_id = ?').all(ventaId) as Pago[];

    return { venta, detalle, pagos: pagosFilas };
  });

  // --- Notificacion en tiempo real a las otras PCs ---
  emitir(
    'venta.creada',
    {
      venta_id: resultado.venta.id,
      numero: resultado.venta.numero,
      total_usd: resultado.venta.total_usd,
      total_ves: resultado.venta.total_ves,
      usuario_id: usuarioId,
      cliente: resultado.venta.cliente,
    },
    terminal ?? `usuario:${usuarioId}`
  );

  return resultado;
}

/**
 * Calcula un pago. Si el pago es en efectivo y se indica el monto recibido,
 * calcula automaticamente el vuelto.
 */
function calcularPago(p: PagoInput, totalUsdVenta: number, tasa: number) {
  const montoUsd = p.monto_usd !== undefined && p.monto_usd !== null
    ? r2(p.monto_usd)
    : r2((p.monto_ves ?? 0) / (tasa || 1));
  const montoVes = p.monto_ves !== undefined && p.monto_ves !== null
    ? r2(p.monto_ves)
    : r2(montoUsd * tasa);

  const recibidoUsd = p.recibido_usd !== undefined && p.recibido_usd !== null
    ? r2(p.recibido_usd)
    : (p.metodo === 'efectivo' ? montoUsd : montoUsd);
  const recibidoVes = p.recibido_ves !== undefined && p.recibido_ves !== null
    ? r2(p.recibido_ves)
    : (p.metodo === 'efectivo' ? montoVes : montoVes);

  const vueltoUsd = p.metodo === 'efectivo' ? r2(Math.max(recibidoUsd - montoUsd, 0)) : 0;
  const vueltoVes = p.metodo === 'efectivo' ? r2(Math.max(recibidoVes - montoVes, 0)) : 0;

  return {
    metodo: p.metodo,
    monto_usd: montoUsd,
    monto_ves: montoVes,
    recibido_usd: recibidoUsd,
    recibido_ves: recibidoVes,
    vuelto_usd: vueltoUsd,
    vuelto_ves: vueltoVes,
    referencia: p.referencia ?? null,
  };
}

/** Obtiene la venta completa (cabecera + detalle + pagos). */
export function obtenerVentaCompleta(id: number): VentaCreada {
  const db = getDb();
  const venta = db.prepare('SELECT * FROM ventas WHERE id = ?').get(id) as Venta | undefined;
  if (!venta) throw noEncontrado(`Venta ${id} no encontrada`);
  const detalle = db.prepare('SELECT * FROM detalle_ventas WHERE venta_id = ?').all(id) as DetalleVenta[];
  const pagos = db.prepare('SELECT * FROM pagos_venta WHERE venta_id = ?').all(id) as Pago[];
  const conId = conFacturaId(venta);
  return {
    venta: { ...conId, fecha_local: utcALocal(conId.fecha) },
    detalle,
    pagos,
  };
}

/** Lista de ventas con filtros (historial de transacciones). */
export function listarVentas(filtros: {
  desde?: string;
  hasta?: string;
  estado?: string;
  usuario_id?: number;
  cliente?: string;
  q?: string;
  limite?: number;
  offset?: number;
} = {}) {
  const db = getDb();
  const where: string[] = [];
  const params: any = {};
  const idFacturaBuscada = parseFacturaId(filtros.q);

  // La busqueda exacta por ID de factura no se limita al rango de fechas.
  if (filtros.desde && idFacturaBuscada === null) {
    where.push('v.fecha >= @desde');
    params.desde = filtros.desde;
  }
  if (filtros.hasta && idFacturaBuscada === null) {
    where.push('v.fecha <= @hasta');
    params.hasta = filtros.hasta;
  }
  if (filtros.estado) {
    where.push('v.estado = @estado');
    params.estado = filtros.estado;
  }
  if (filtros.usuario_id) {
    where.push('v.usuario_id = @usuario_id');
    params.usuario_id = filtros.usuario_id;
  }
  if (filtros.cliente) {
    where.push('v.cliente LIKE @cliente');
    params.cliente = `%${filtros.cliente}%`;
  }
  if (idFacturaBuscada !== null) {
    where.push('v.id = @idFactura');
    params.idFactura = idFacturaBuscada + 1;
  } else if (filtros.q?.trim()) {
    where.push('(v.numero LIKE @q OR v.cliente LIKE @q OR v.documento LIKE @q)');
    params.q = `%${filtros.q.trim()}%`;
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM ventas v ${whereSql}`).get(params) as { n: number }
  ).n;

  const filas = db
    .prepare(
      `SELECT v.*, (v.id - 1) AS factura_id, u.nombre AS cajero,
              (SELECT GROUP_CONCAT(p.metodo) FROM pagos_venta p WHERE p.venta_id = v.id) AS metodos_pago,
              (SELECT COUNT(*) FROM detalle_ventas d WHERE d.venta_id = v.id) AS items
       FROM ventas v
       LEFT JOIN usuarios u ON v.usuario_id = u.id
       ${whereSql}
       ORDER BY v.id DESC
       LIMIT @limite OFFSET @offset`
    )
    .all({ ...params, limite: filtros.limite ?? 100, offset: filtros.offset ?? 0 }) as Array<
    Venta & { cajero?: string; metodos_pago?: string; items?: number }
  >;

  return {
    filas: filas.map((f) => ({ ...f, fecha_local: utcALocal(f.fecha) })),
    total,
  };
}

/**
 * Anula una venta. Requiere rol administrador y PIN de anulacion.
 * Devuelve el stock al inventario y genera el movimiento inverso.
 */
export function anularVenta(
  id: number,
  motivo: string,
  usuarioId: number,
  pinAdmin: string
): VentaCreada {
  const db = getDb();

  // Validacion del PIN de administrador
  const admin = db
    .prepare('SELECT pin_anulacion FROM usuarios WHERE id = ? AND rol = ? AND activo = 1')
    .get(usuarioId, 'admin') as { pin_anulacion: string | null } | undefined;

  if (!admin) throw badRequest('Solo un administrador activo puede anular ventas');
  if (!admin.pin_anulacion) throw badRequest('No hay PIN de anulacion configurado para el administrador');

  const bcrypt = require('bcryptjs');
  if (!bcrypt.compareSync(String(pinAdmin), admin.pin_anulacion)) {
    throw badRequest('PIN de anulacion incorrecto');
  }
  if (!motivo || motivo.trim().length < 5) {
    throw badRequest('Debe indicar el motivo de la anulacion (minimo 5 caracteres)');
  }

  return enTransaccionConReintentos(() => {
    const venta = db.prepare('SELECT * FROM ventas WHERE id = ?').get(id) as Venta | undefined;
    if (!venta) throw noEncontrado(`Venta ${id} no encontrada`);
    if (venta.estado === 'anulada') throw conflicto('La venta ya esta anulada');

    db.prepare(
      `UPDATE ventas
       SET estado = 'anulada', anulada_por = ?, anulada_en = ?, motivo_anulacion = ?
       WHERE id = ?`
    ).run(usuarioId, ahoraUtc(), motivo.trim(), id);

    // Devolucion del stock
    const detalle = db.prepare('SELECT * FROM detalle_ventas WHERE venta_id = ?').all(id) as DetalleVenta[];
    for (const linea of detalle) {
      if (linea.producto_id) {
        descontarStock(db, linea.producto_id, linea.cantidad, id, usuarioId, 'anulacion');
      }
    }

    // Reverso del efectivo en caja
    if (venta.caja_id) {
      const efectivo = db
        .prepare(
          "SELECT * FROM pagos_venta WHERE venta_id = ? AND metodo = 'efectivo'"
        )
        .get(id) as Pago | undefined;
      if (efectivo) {
        db.prepare(
          `INSERT INTO movimientos_caja (caja_id, tipo, monto_usd, monto_ves, concepto, usuario_id)
           VALUES (?, 'anulacion', ?, ?, ?, ?)`
        ).run(
          venta.caja_id,
          -efectivo.monto_usd,
          -efectivo.monto_ves,
          `Anulacion venta ${venta.numero}`,
          usuarioId
        );
      }
    }

    auditar(usuarioId, 'anular', 'venta', id, venta as any, { estado: 'anulada', motivo });

    emitir('venta.anulada', { venta_id: id, numero: venta.numero, motivo }, `usuario:${usuarioId}`);

    const nueva = db.prepare('SELECT * FROM ventas WHERE id = ?').get(id) as Venta;
    const det = db.prepare('SELECT * FROM detalle_ventas WHERE venta_id = ?').all(id) as DetalleVenta[];
    const pag = db.prepare('SELECT * FROM pagos_venta WHERE venta_id = ?').all(id) as Pago[];
    return { venta: conFacturaId(nueva), detalle: det, pagos: pag };
  });
}

/** Reimprime / consulta el ticket de una venta. */
export function datosTicket(id: number) {
  const db = getDb();
  const venta = db.prepare('SELECT * FROM ventas WHERE id = ?').get(id) as any;
  if (!venta) throw noEncontrado(`Venta ${id} no encontrada`);

  const cajero = db.prepare('SELECT nombre FROM usuarios WHERE id = ?').get(venta.usuario_id) as
    | { nombre: string }
    | undefined;

  const detalle = db.prepare('SELECT * FROM detalle_ventas WHERE venta_id = ?').all(id) as any[];
  const pagos = db.prepare('SELECT * FROM pagos_venta WHERE venta_id = ?').all(id) as any[];

  return { venta: conFacturaId(venta), detalle, pagos, cajero: cajero?.nombre ?? 'Sistema' };
}
