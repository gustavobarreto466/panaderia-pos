import { getDb, enTransaccionConReintentos } from '../../db/database';
import { auditar } from '../catalogos/catalogos.service';
import { emitir } from '../eventos/eventos.service';
import { tasaVigente } from '../moneda/moneda.service';
import { r2 } from '../../utils/decimal';
import { badRequest, conflicto, noEncontrado } from '../../utils/http';
import { ahoraUtc } from '../../utils/fechas';

/**
 * Gestion de CAJA (turnos de venta).
 * Cada caja abre su turno con un fondo en efectivo, cobra durante el turno
 * y cierra declarando el efectivo contado. El sistema compara lo esperado
 * con lo contado y reporta la diferencia (sobrante/faltante).
 */

export function cajaAbierta(usuarioId?: number): any | null {
  const db = getDb();
  const fila = db
    .prepare(
      `SELECT c.*, u.nombre AS usuario_nombre
       FROM cajas c LEFT JOIN usuarios u ON u.id = c.usuario_id
       WHERE c.estado = 'abierta' ${usuarioId ? 'AND c.usuario_id = @usuario_id' : ''}
       ORDER BY c.id DESC LIMIT 1`
    )
    .get(usuarioId ? { usuario_id: usuarioId } : {}) as any;
  return fila ?? null;
}

export function abrirCaja(
  usuarioId: number,
  montoInicialUsd: number,
  terminalId: number | null = null
) {
  return enTransaccionConReintentos(() => {
    const db = getDb();

    const abierta = db
      .prepare("SELECT id FROM cajas WHERE estado = 'abierta' AND usuario_id = ?")
      .get(usuarioId) as { id: number } | undefined;

    if (abierta) {
      throw conflicto('Ya tienes una caja abierta. Debes cerrarla antes de abrir otra.');
    }

    const tasa = tasaVigente().usd_ves;

    const info = db
      .prepare(
        `INSERT INTO cajas (usuario_id, terminal_id, fecha_apertura, monto_inicial_usd,
                            monto_inicial_ves, tasa_cambio)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        usuarioId,
        terminalId,
        ahoraUtc(),
        r2(montoInicialUsd),
        r2(montoInicialUsd * tasa),
        tasa
      );

    const cajaId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO movimientos_caja (caja_id, tipo, monto_usd, monto_ves, concepto, usuario_id)
       VALUES (?, 'apertura', ?, ?, 'Apertura de caja', ?)`
    ).run(cajaId, r2(montoInicialUsd), r2(montoInicialUsd * tasa), usuarioId);

    auditar(usuarioId, 'abrir', 'caja', cajaId, null, { monto_inicial_usd: montoInicialUsd });

    const caja = db.prepare('SELECT * FROM cajas WHERE id = ?').get(cajaId);
    emitir('caja.abierta', { caja_id: cajaId, usuario_id: usuarioId });
    return caja;
  });
}

/** Totales calculados del turno en curso. */
export function resumenCaja(cajaId: number) {
  const db = getDb();
  const caja = db.prepare('SELECT * FROM cajas WHERE id = ?').get(cajaId) as any;
  if (!caja) throw noEncontrado('Caja no encontrada');

  const pagos = db
    .prepare(
      `SELECT p.metodo,
              COALESCE(SUM(p.monto_usd), 0) AS monto_usd,
              COALESCE(SUM(p.monto_ves), 0) AS monto_ves
       FROM pagos_venta p
       JOIN ventas v ON v.id = p.venta_id
       WHERE v.caja_id = ? AND v.estado = 'completada'
       GROUP BY p.metodo`
    )
    .all(cajaId) as any[];

  const porMetodo: Record<string, { usd: number; ves: number }> = {};
  let efectivoUsd = 0;
  let efectivoVes = 0;
  let tarjetaUsd = 0;
  let transfUsd = 0;
  let movilUsd = 0;

  for (const p of pagos) {
    porMetodo[p.metodo] = { usd: r2(p.monto_usd), ves: r2(p.monto_ves) };
    if (p.metodo === 'efectivo') {
      efectivoUsd += p.monto_usd;
      efectivoVes += p.monto_ves;
    } else if (p.metodo === 'tarjeta' || p.metodo === 'punto_venta') {
      tarjetaUsd += p.monto_usd;
    } else if (p.metodo === 'transferencia') {
      transfUsd += p.monto_usd;
    } else if (p.metodo === 'pago_movil') {
      movilUsd += p.monto_usd;
    }
  }

  const ventas = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total_usd),0) AS total_usd
       FROM ventas WHERE caja_id = ? AND estado = 'completada'`
    )
    .get(cajaId) as { n: number; total_usd: number };

  const esperadoEfectivoUsd = r2(caja.monto_inicial_usd + efectivoUsd);
  const esperadoEfectivoVes = r2(caja.monto_inicial_ves + efectivoVes);

  return {
    caja,
    ventas: ventas.n,
    total_ventas_usd: r2(ventas.total_usd),
    total_ventas_ves: r2(ventas.total_usd * caja.tasa_cambio),
    por_metodo: porMetodo,
    efectivo_usd: r2(efectivoUsd),
    efectivo_ves: r2(efectivoVes),
    tarjeta_usd: r2(tarjetaUsd),
    transferencia_usd: r2(transfUsd),
    pago_movil_usd: r2(movilUsd),
    esperado_efectivo_usd: esperadoEfectivoUsd,
    esperado_efectivo_ves: esperadoEfectivoVes,
  };
}

export function cerrarCaja(
  cajaId: number,
  efectivoContadoUsd: number,
  notas: string | null,
  usuarioId: number
) {
  return enTransaccionConReintentos(() => {
    const db = getDb();
    const caja = db.prepare('SELECT * FROM cajas WHERE id = ?').get(cajaId) as any;
    if (!caja) throw noEncontrado('Caja no encontrada');
    if (caja.estado !== 'abierta') throw conflicto('La caja ya esta cerrada');
    if (caja.usuario_id !== usuarioId) {
      throw badRequest('Solo el cajero que abrio la caja puede cerrarla');
    }

    const resumen = resumenCaja(cajaId);
    const diferencia = r2(efectivoContadoUsd - resumen.esperado_efectivo_usd);

    db.prepare(
      `UPDATE cajas
       SET fecha_cierre = ?, total_efectivo_usd = ?, total_tarjeta_usd = ?,
           total_transf_usd = ?, total_pago_movil_usd = ?,
           esperado_efectivo_usd = ?, diferencia_usd = ?, notas = ?,
           estado = 'cerrada', cerrado_por = ?
       WHERE id = ?`
    ).run(
      ahoraUtc(),
      resumen.efectivo_usd,
      resumen.tarjeta_usd,
      resumen.transferencia_usd,
      resumen.pago_movil_usd,
      resumen.esperado_efectivo_usd,
      diferencia,
      notas,
      usuarioId,
      cajaId
    );

    db.prepare(
      `INSERT INTO movimientos_caja (caja_id, tipo, monto_usd, monto_ves, concepto, usuario_id)
       VALUES (?, 'cierre', ?, ?, ?, ?)`
    ).run(
      cajaId,
      r2(efectivoContadoUsd),
      r2(efectivoContadoUsd * caja.tasa_cambio),
      `Cierre de caja (dif: ${diferencia})`,
      usuarioId
    );

    auditar(usuarioId, 'cerrar', 'caja', cajaId, caja as any, {
      diferencia_usd: diferencia,
      efectivo_contado: efectivoContadoUsd,
    });

    emitir('caja.cerrada', { caja_id: cajaId, diferencia_usd: diferencia });

    return db.prepare('SELECT * FROM cajas WHERE id = ?').get(cajaId);
  });
}

/** Historial de cajas (turnos). */
export function listarCajas(limite = 50) {
  const db = getDb();
  return db
    .prepare(
      `SELECT c.*, u.nombre AS usuario_nombre,
              (SELECT COUNT(*) FROM ventas v WHERE v.caja_id = c.id AND v.estado='completada') AS ventas
       FROM cajas c
       LEFT JOIN usuarios u ON u.id = c.usuario_id
       ORDER BY c.id DESC LIMIT ?`
    )
    .all(limite);
}

/** Movimientos de efectivo del turno. */
export function movimientosCaja(cajaId: number) {
  const db = getDb();
  return db
    .prepare(
      `SELECT m.*, u.nombre AS usuario_nombre
       FROM movimientos_caja m
       LEFT JOIN usuarios u ON u.id = m.usuario_id
       WHERE m.caja_id = ? ORDER BY m.id DESC`
    )
    .all(cajaId);
}
