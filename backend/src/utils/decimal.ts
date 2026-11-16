/**
 * Utilidades de precision decimal.
 * Todo el dinero se guarda en REAL (SQLite) pero se redondea de forma
 * explicita para evitar errores de coma flotante (0.1 + 0.2 != 0.3).
 */

/** Redondea a `decimales` posiciones usando metodo half-up (no banker's). */
export function redondear(valor: number, decimales = 2): number {
  if (!Number.isFinite(valor)) return 0;
  const factor = Math.pow(10, decimales);
  const signo = valor < 0 ? -1 : 1;
  const v = Math.abs(valor);
  // epsilon evita el classic 1.005 -> 1.00 por error de representacion binaria
  return (signo * Math.round((v + Number.EPSILON * v) * factor)) / factor;
}

/** Redondea a 4 decimales (precision de costos USD). */
export const r4 = (v: number): number => redondear(v, 4);

/** Redondea a 2 decimales (precision monetaria). */
export const r2 = (v: number): number => redondear(v, 2);

/** Redondea a 3 decimales (KG con tercios, ej: 1.250 kg). */
export const r3 = (v: number): number => redondear(v, 3);

/**
 * Convierte un valor a USD desde VES usando la tasa.
 * tasa = 1 USD = X VES
 */
export const vesAUsd = (ves: number, tasa: number): number =>
  tasa > 0 ? r4(ves / tasa) : 0;

/** Convierte un valor de USD a VES usando la tasa. */
export const usdAVes = (usd: number, tasa: number): number => r2(usd * tasa);

/** Suma una lista de numeros redondeando el resultado. */
export const suma = (valores: number[], decimales = 2): number =>
  redondear(valores.reduce((a, b) => a + (b || 0), 0), decimales);

/** Convierte un string a numero seguro (acepta "1.234,56" y "1,234.56"). */
export function parseNum(v: unknown, porDefecto = 0): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : porDefecto;
  if (typeof v !== 'string') return porDefecto;
  const limpio = v.replace(/\s/g, '').replace(/[^\d,.\-]/g, '');
  if (!limpio) return porDefecto;
  // Si tiene coma y punto: el punto es el separador de miles
  if (limpio.includes(',') && limpio.includes('.')) {
    const n = Number(limpio.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) ? n : porDefecto;
  }
  // Solo coma: separador decimal
  if (limpio.includes(',') && !limpio.includes('.')) {
    const n = Number(limpio.replace(',', '.'));
    return Number.isFinite(n) ? n : porDefecto;
  }
  const n = Number(limpio);
  return Number.isFinite(n) ? n : porDefecto;
}

/** Convierte un string a boolean ('1','true','si','yes' => true). */
export function parseBool(v: unknown, porDefecto = false): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  if (typeof v !== 'string') return porDefecto;
  const s = v.trim().toLowerCase();
  if (['1', 'true', 'si', 'sí', 'yes', 'y'].includes(s)) return true;
  if (['0', 'false', 'no', 'n'].includes(s)) return false;
  return porDefecto;
}

/**
 * Calcula el impuesto de una base imponible por porcentaje.
 * `iva_pct` es la alicuota (16 = 16%).
 */
export const impuesto = (base: number, ivaPct: number): number => r2((base * ivaPct) / 100);
