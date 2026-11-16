import { getDb } from '../../db/database';
import { env } from '../../config/env';
import { TasaCambio } from '../../types';
import { hoyISO } from '../../utils/fechas';
import { r2 } from '../../utils/decimal';
import { noEncontrado } from '../../utils/http';

/**
 * Servicio de multimoneda con base dual:
 *   - USD : moneda de REFERENCIA. Todos los precios del catalogo (costo y venta)
 *           se almacenan en dolares. Es la moneda "estable" del negocio.
 *   - VES : moneda de COBRO. Lo que el cliente paga en el mostrador.
 *
 * La tasa se toma de la tabla `tasas_cambio` (una por fecha) y se COPIA
 * (snapshot) en cada venta, de modo que un cambio de tasa del dia siguiente
 * no altera los reportes historicos.
 */

/** Devuelve la tasa vigente (hoy) o la mas reciente disponible. */
export function tasaVigente(fecha: string = hoyISO()): TasaCambio {
  const db = getDb();
  let tasa = db
    .prepare('SELECT * FROM tasas_cambio WHERE fecha = ?')
    .get(fecha) as TasaCambio | undefined;

  if (!tasa) {
    tasa = db
      .prepare('SELECT * FROM tasas_cambio ORDER BY fecha DESC LIMIT 1')
      .get() as TasaCambio | undefined;
  }

  if (!tasa) {
    // Sin tasa registrada: se usa el valor inicial del .env
    const inicial = env.tasaCambioInicial;
    upsertTasa(fecha, inicial, 'sistema', null, 'Tasa inicial del sistema');
    tasa = db.prepare('SELECT * FROM tasas_cambio WHERE fecha = ?').get(fecha) as TasaCambio;
  }
  return tasa;
}

/** Registra o actualiza la tasa de un dia. */
export function upsertTasa(
  fecha: string,
  usdVes: number,
  fuente = 'manual',
  usuarioId: number | null = null,
  nota: string | null = null,
  compra: number | null = null,
  venta: number | null = null
): TasaCambio {
  const db = getDb();
  db.prepare(
    `INSERT INTO tasas_cambio (fecha, usd_ves, compra, venta, fuente, usuario_id, nota)
     VALUES (@fecha, @usd_ves, @compra, @venta, @fuente, @usuario_id, @nota)
     ON CONFLICT(fecha) DO UPDATE SET
       usd_ves = @usd_ves,
       compra  = COALESCE(@compra, tasas_cambio.compra),
       venta   = COALESCE(@venta,  tasas_cambio.venta),
       fuente  = @fuente,
       nota    = @nota`
  ).run({
    fecha,
    usd_ves: r2(usdVes),
    compra,
    venta,
    fuente,
    usuario_id: usuarioId,
    nota,
  });

  return db.prepare('SELECT * FROM tasas_cambio WHERE fecha = ?').get(fecha) as TasaCambio;
}

/** Lista de tasas (ultimas N). */
export function listarTasas(limite = 60): TasaCambio[] {
  return getDb()
    .prepare('SELECT * FROM tasas_cambio ORDER BY fecha DESC LIMIT ?')
    .all(limite) as TasaCambio[];
}

/** Historial de la tasa para graficas. */
export function historicoTasas(dias = 30): { fecha: string; usd_ves: number }[] {
  return getDb()
    .prepare(
      `SELECT fecha, usd_ves FROM tasas_cambio
       ORDER BY fecha DESC LIMIT ?`
    )
    .all(dias) as { fecha: string; usd_ves: number }[];
}

/** Convierte un monto USD a VES usando una tasa. */
export function aVes(usd: number, tasa: number): number {
  return r2(usd * tasa);
}

/** Convierte un monto VES a USD usando una tasa. */
export function aUsd(ves: number, tasa: number): number {
  if (!tasa) return 0;
  return r2(ves / tasa);
}

/**
 * Convierte el precio de venta del catalogo (USD) al precio mostrado
 * al cliente final (VES), ya con el IVA incluido segun la politica del negocio.
 *
 * Politica por defecto: el precio de catalogo ya incluye IVA, por lo que el
 * precio de venta en VES = precio_usd * tasa. Si la configuracion dice
 * "precios sin IVA", se suma el impuesto.
 */
export function precioEnVes(
  precioUsd: number,
  ivaPct: number,
  tasa: number,
  precioIncluyeIVA: boolean
): number {
  const base = precioIncluyeIVA ? precioUsd : r2(precioUsd * (1 + ivaPct / 100));
  return aVes(base, tasa);
}

/** Estado de la moneda para mostrarlo en la UI. */
export function estadoMoneda() {
  const tasa = tasaVigente();
  const anterior = getDb()
    .prepare(
      'SELECT usd_ves FROM tasas_cambio WHERE fecha < ? ORDER BY fecha DESC LIMIT 1'
    )
    .get(tasa.fecha) as { usd_ves: number } | undefined;

  const variacion = anterior?.usd_ves
    ? r2(((tasa.usd_ves - anterior.usd_ves) / anterior.usd_ves) * 100)
    : 0;

  return {
    base: env.monedaBase,
    cobro: env.monedaCobro,
    tasa: tasa.usd_ves,
    fecha: tasa.fecha,
    variacion_pct: variacion,
    simbolo_base: '$',
    simbolo_cobro: 'Bs.',
    precios_incluyen_iva: getConfig('PRECIOS_INCLUYEN_IVA', '1') === '1',
    ticket_ancho: getConfig('TICKET_ANCHO', '58') === '80' ? '80' : '58',
  };
}

/** Lee un valor de la tabla configuracion. */
export function getConfig(clave: string, porDefecto = ''): string {
  const fila = getDb()
    .prepare('SELECT valor FROM configuracion WHERE clave = ?')
    .get(clave) as { valor: string | null } | undefined;
  return fila?.valor ?? porDefecto;
}

/** Escribe (upsert) un valor de configuracion. */
export function setConfig(
  clave: string,
  valor: string,
  tipo = 'texto',
  descripcion?: string,
  usuarioId?: number | null
): void {
  getDb()
    .prepare(
      `INSERT INTO configuracion (clave, valor, tipo, descripcion)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(clave) DO UPDATE SET valor = excluded.valor, tipo = excluded.tipo,
         descripcion = COALESCE(excluded.descripcion, configuracion.descripcion)`
    )
    .run(clave, valor, tipo, descripcion ?? null);

  if (usuarioId) {
    getDb()
      .prepare(
        `INSERT INTO auditoria (usuario_id, usuario_nombre, accion, entidad, entidad_id, datos_despues)
         VALUES (?, ?, 'actualizar', 'configuracion', NULL, ?)`
      )
      .run(
        usuarioId,
        'configuracion',
        JSON.stringify({ clave, valor })
      );
  }
}

/** Todas las claves de configuracion. */
export function listarConfig(): Record<string, string> {
  const filas = getDb().prepare('SELECT clave, valor FROM configuracion').all() as {
    clave: string;
    valor: string | null;
  }[];
  return Object.fromEntries(filas.map((f) => [f.clave, f.valor ?? '']));
}

/** Exige que exista una tasa registrada; util para el arranque del servidor. */
export function asegurarTasa(): TasaCambio {
  const tasa = tasaVigente();
  if (!tasa) throw noEncontrado('No hay tasa de cambio configurada');
  return tasa;
}
