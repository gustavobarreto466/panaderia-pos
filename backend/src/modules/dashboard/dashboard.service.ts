import { getDb } from '../../db/database';
import { alertasStock, valorInventario } from '../inventario/inventario.service';
import { estadoMoneda } from '../moneda/moneda.service';
import { r2 } from '../../utils/decimal';
import { desplazarDias, hoyISO, rangoDia } from '../../utils/fechas';

/**
 * Dashboard / Panel de control.
 * Todas las cifras se calculan sobre `ventas.estado = 'completada'`
 * (las anuladas se excluyen de los totales pero se muestran aparte).
 */

interface Rango {
  desde: string;
  hasta: string;
}

function rangoDeFechas(desde: string, hasta: string): Rango {
  return { desde: `${desde} 00:00:00`, hasta: `${hasta} 23:59:59` };
}

function totalesPorRango(db: any, desde: string, hasta: string) {
  const fila = db
    .prepare(
      `SELECT COUNT(*) AS ventas,
              COALESCE(SUM(total_usd), 0) AS total_usd,
              COALESCE(SUM(total_ves), 0) AS total_ves,
              COALESCE(SUM(impuesto_usd), 0) AS impuesto_usd,
              COALESCE(SUM(descuento_usd), 0) AS descuento_usd,
              COALESCE(SUM(costo_total_usd), 0) AS costo_usd,
              COUNT(DISTINCT cliente) AS clientes
       FROM ventas
       WHERE estado = 'completada' AND fecha BETWEEN @desde AND @hasta`
    )
    .get({ desde, hasta }) as any;

  const anuladas = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total_usd),0) AS total_usd
       FROM ventas WHERE estado = 'anulada' AND fecha BETWEEN @desde AND @hasta`
    )
    .get({ desde, hasta }) as any;

  const items = db
    .prepare(
      `SELECT COALESCE(SUM(d.cantidad),0) AS unidades
       FROM detalle_ventas d JOIN ventas v ON v.id = d.venta_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta`
    )
    .get({ desde, hasta }) as any;

  const totalUsd = r2(fila.total_usd);
  const costoUsd = r2(fila.costo_usd);

  return {
    ventas: fila.ventas,
    total_usd: totalUsd,
    total_ves: r2(fila.total_ves),
    impuesto_usd: r2(fila.impuesto_usd),
    descuento_usd: r2(fila.descuento_usd),
    costo_usd: costoUsd,
    utilidad_usd: r2(totalUsd - costoUsd),
    margen_pct: totalUsd > 0 ? r2(((totalUsd - costoUsd) / totalUsd) * 100) : 0,
    unidades: r2(items.unidades),
    ticket_promedio_usd: fila.ventas > 0 ? r2(totalUsd / fila.ventas) : 0,
    clientes: fila.clientes,
    anuladas: anuladas.n,
    monto_anulado_usd: r2(anuladas.total_usd),
  };
}

/** Serie de ventas por dia (para la grafica). */
function serieDias(db: any, dias: number) {
  const filas = db
    .prepare(
      `SELECT substr(fecha,1,10) AS dia,
              COUNT(*) AS ventas,
              COALESCE(SUM(total_usd),0) AS total_usd,
              COALESCE(SUM(total_ves),0) AS total_ves
       FROM ventas
       WHERE estado='completada' AND fecha >= ?
       GROUP BY dia ORDER BY dia`
    )
    .all(`${desplazarDias(-dias + 1)} 00:00:00`) as any[];

  const mapa = new Map(filas.map((f) => [f.dia, f]));
  const salida: any[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const dia = desplazarDias(-i);
    const f = mapa.get(dia);
    salida.push({
      dia,
      ventas: f?.ventas ?? 0,
      total_usd: r2(f?.total_usd ?? 0),
      total_ves: r2(f?.total_ves ?? 0),
    });
  }
  return salida;
}

/** Ventas por hora del dia (grafica de barras). */
function ventasPorHora(db: any, dia: string) {
  const filas = db
    .prepare(
      `SELECT strftime('%H', fecha) AS hora, COUNT(*) AS ventas,
              COALESCE(SUM(total_usd),0) AS total_usd
       FROM ventas
       WHERE estado='completada' AND fecha BETWEEN @desde AND @hasta
       GROUP BY hora ORDER BY hora`
    )
    .all({ desde: `${dia} 00:00:00`, hasta: `${dia} 23:59:59` }) as any[];

  const mapa = new Map(filas.map((f) => [f.hora, f]));
  const salida: any[] = [];
  for (let h = 7; h <= 21; h++) {
    const k = String(h).padStart(2, '0');
    const f = mapa.get(k);
    salida.push({ hora: `${k}:00`, ventas: f?.ventas ?? 0, total_usd: r2(f?.total_usd ?? 0) });
  }
  return salida;
}

/** Productos mas vendidos. */
function topProductos(db: any, desde: string, hasta: string, limite = 10) {
  return db
    .prepare(
      `SELECT d.codigo, d.descripcion,
              COALESCE(SUM(d.cantidad),0) AS unidades,
              COALESCE(SUM(d.total_usd),0) AS total_usd,
              COALESCE(SUM(d.total_costo_usd),0) AS costo_usd
       FROM detalle_ventas d JOIN ventas v ON v.id = d.venta_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta
       GROUP BY d.codigo, d.descripcion
       ORDER BY total_usd DESC LIMIT @limite`
    )
    .all({ desde, hasta, limite })
    .map((f: any) => ({
      ...f,
      unidades: r2(f.unidades),
      total_usd: r2(f.total_usd),
      utilidad_usd: r2(f.total_usd - f.costo_usd),
    }));
}

/** Distribucion por forma de pago. */
function formasDePago(db: any, desde: string, hasta: string) {
  return db
    .prepare(
      `SELECT p.metodo, COUNT(DISTINCT p.venta_id) AS operaciones,
              COALESCE(SUM(p.monto_usd),0) AS total_usd,
              COALESCE(SUM(p.monto_ves),0) AS total_ves
       FROM pagos_venta p JOIN ventas v ON v.id = p.venta_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta
       GROUP BY p.metodo ORDER BY total_usd DESC`
    )
    .all({ desde, hasta })
    .map((f: any) => ({
      ...f,
      total_usd: r2(f.total_usd),
      total_ves: r2(f.total_ves),
    }));
}

/** Ventas por categoria. */
function ventasPorCategoria(db: any, desde: string, hasta: string) {
  return db
    .prepare(
      `SELECT COALESCE(c.nombre, 'Sin categoria') AS categoria,
              COALESCE(SUM(d.total_usd),0) AS total_usd,
              COALESCE(SUM(d.cantidad),0) AS unidades
       FROM detalle_ventas d
       JOIN ventas v ON v.id = d.venta_id
       LEFT JOIN productos p ON p.id = d.producto_id
       LEFT JOIN categorias c ON c.id = p.categoria_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta
       GROUP BY categoria ORDER BY total_usd DESC`
    )
    .all({ desde, hasta })
    .map((f: any) => ({ ...f, total_usd: r2(f.total_usd) }));
}

/** Rango del mes en curso. */
function rangoMes(): Rango {
  const hoy = hoyISO();
  const mes = hoy.slice(0, 7);
  const primero = `${mes}-01`;
  return rangoDeFechas(primero, hoy);
}

/** Rango de la semana (lunes a hoy). */
function rangoSemana(): Rango {
  const hoy = new Date();
  const dia = hoy.getDay(); // 0 dom, 1 lun...
  const retroceder = dia === 0 ? 6 : dia - 1;
  const lunes = desplazarDias(-retroceder);
  return rangoDeFechas(lunes, hoyISO());
}

export function resumenDashboard() {
  const db = getDb();
  const hoy = hoyISO();

  const dia = rangoDeFechas(hoy, hoy);
  const semana = rangoSemana();
  const mes = rangoMes();
  const ayer = rangoDeFechas(desplazarDias(-1), desplazarDias(-1));

  const tDia = totalesPorRango(db, dia.desde, dia.hasta);
  const tSemana = totalesPorRango(db, semana.desde, semana.hasta);
  const tMes = totalesPorRango(db, mes.desde, mes.hasta);
  const tAyer = totalesPorRango(db, ayer.desde, ayer.hasta);

  const variacion = tAyer.total_usd > 0
    ? r2(((tDia.total_usd - tAyer.total_usd) / tAyer.total_usd) * 100)
    : null;

  return {
    fecha: hoy,
    dia: tDia,
    ayer: tAyer,
    variacion_vs_ayer_pct: variacion,
    semana: tSemana,
    mes: tMes,
    inventario: valorInventario(),
    moneda: estadoMoneda(),
    alertas_stock: alertasStock().slice(0, 12),
    total_alertas_stock: alertasStock().length,
    top_productos: topProductos(db, dia.desde, dia.hasta, 8),
    top_productos_mes: topProductos(db, mes.desde, mes.hasta, 8),
    formas_pago: formasDePago(db, dia.desde, dia.hasta),
    formas_pago_mes: formasDePago(db, mes.desde, mes.hasta),
    por_categoria: ventasPorCategoria(db, dia.desde, dia.hasta),
    serie_dias: serieDias(db, 14),
    por_hora: ventasPorHora(db, hoy),
  };
}

/** Movimientos recientes de inventario para el panel. */
export function actividadReciente(limite = 15) {
  const db = getDb();
  return db
    .prepare(
      `SELECT m.id, m.tipo, m.cantidad, m.stock_resultante, m.creado_en, m.nota, m.referencia,
              p.codigo, p.descripcion, p.unidad_medida,
              u.nombre AS usuario_nombre
       FROM movimientos_inventario m
       LEFT JOIN productos p ON p.id = m.producto_id
       LEFT JOIN usuarios u ON u.id = m.usuario_id
       ORDER BY m.id DESC LIMIT ?`
    )
    .all(limite);
}

/** Ventas recientes (ultimas del dia) para el panel. */
export function ventasRecientes(limite = 10) {
  const db = getDb();
  return db
    .prepare(
      `SELECT v.id, v.numero, v.fecha, v.cliente, v.total_usd, v.total_ves, v.estado, v.tasa_cambio,
              u.nombre AS cajero
       FROM ventas v LEFT JOIN usuarios u ON u.id = v.usuario_id
       ORDER BY v.id DESC LIMIT ?`
    )
    .all(limite);
}
