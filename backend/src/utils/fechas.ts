/** Helpers de fecha/hora en zona horaria local del negocio. */

const TZ = process.env.TZ_APP || 'America/Caracas';

/** Fecha local en formato YYYY-MM-DD. */
export function hoyISO(d: Date = new Date()): string {
  const f = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return f.format(d);
}

/** Marca de tiempo local YYYY-MM-DD HH:MM:SS. */
export function ahoraLocal(d: Date = new Date()): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
    .format(d)
    .replace(',', '');
  return p;
}

/** Marca de tiempo UTC (lo que guarda SQLite con datetime('now')). */
export const ahoraUtc = (): string => new Date().toISOString().replace('T', ' ').slice(0, 19);

/** Devuelve la fecha local desplazada N dias (negativo = hacia atras). */
export function desplazarDias(dias: number, desde: Date = new Date()): string {
  const d = new Date(desde);
  d.setDate(d.getDate() + dias);
  return hoyISO(d);
}

/** Devuelve el rango [inicio, fin] de un dia en formato YYYY-MM-DD. */
export function rangoDia(fecha: string): { inicio: string; fin: string } {
  return { inicio: `${fecha} 00:00:00`, fin: `${fecha} 23:59:59` };
}

/**
 * Interpreta una marca guardada en la BD. Las fechas de la BD se guardan en UTC
 * con el formato "YYYY-MM-DD HH:mm:ss" (ver ahoraUtc). Sin el sufijo "Z", JavaScript
 * las tomaria como hora local y el ticket mostraria la hora con 4 horas de mas.
 */
export function parsearFechaUtc(fecha: string): Date | null {
  if (!fecha) return null;
  const texto = String(fecha).trim();
  // Si ya trae zona horaria (Z o +HH:MM), respetarla; si no, es UTC de la BD.
  const conZona = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(texto);
  const d = new Date(conZona ? texto : `${texto.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Convierte una marca UTC de la BD a la hora local del negocio (YYYY-MM-DD HH:mm:ss). */
export function utcALocal(fechaUtc: string): string {
  const d = parsearFechaUtc(fechaUtc);
  return d ? ahoraLocal(d) : fechaUtc ?? '';
}

/** Etiqueta legible de la fecha para reportes y tickets, en hora local del negocio. */
export function fechaLegible(fechaISO: string, conSegundos = false): string {
  const d = parsearFechaUtc(fechaISO);
  if (!d) return fechaISO ?? '';
  return new Intl.DateTimeFormat('es-VE', {
    timeZone: TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(conSegundos ? { second: '2-digit' } : {}),
    hour12: false,
  }).format(d);
}
