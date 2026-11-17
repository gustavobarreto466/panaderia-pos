import fs from 'fs';
import path from 'path';
import { env } from '../../config/env';
import { getDb } from '../../db/database';
import { auditar } from '../catalogos/catalogos.service';
import { badRequest, noEncontrado } from '../../utils/http';

/**
 * RESPALDOS DE LA BASE DE DATOS (solo administrador).
 *
 * Usa la API de backup en caliente de SQLite (`db.backup`), la misma que
 * `respaldar-base.ps1`: copia la base de forma consistente aunque las cajas
 * esten vendiendo en ese momento. No hay que detener el servidor.
 *
 * Los archivos se guardan en BACKUP_DIR (por defecto C:\respaldos) con el
 * nombre panaderia-AAAAMMDD-HHMMSS.db y se conservan los ultimos
 * BACKUP_RETENCION (30 por defecto).
 */

export interface Respaldo {
  nombre: string;
  tamano: number;
  creado_en: string;
}

export interface EstadoRespaldos {
  carpeta: string;
  retencion: number;
  automatico: boolean;
  hora: string;
  dias: number;
  proximo: string | null;
  ultimo: Respaldo | null;
  horas_sin_respaldo: number | null;
  respaldos: Respaldo[];
}

/** Solo acepta los nombres que genera el sistema (evita rutas arbitrarias). */
const PATRON = /^panaderia-\d{8}-\d{6}(?:-\d+)?\.db$/;

let carpetaElegida: string | null = null;

/**
 * Carpeta de respaldos. Si la configurada no se puede crear (disco ausente,
 * permisos), cae a una carpeta dentro del proyecto para no dejar al sistema
 * sin respaldo.
 */
export function carpetaRespaldos(): string {
  if (carpetaElegida) return carpetaElegida;

  try {
    fs.mkdirSync(env.backupDir, { recursive: true });
    carpetaElegida = env.backupDir;
    return carpetaElegida;
  } catch (err: any) {
    console.warn(`[RESPALDO] No se pudo usar la carpeta ${env.backupDir}: ${err?.message || err}`);
  }

  const alternativa = path.resolve(process.cwd(), 'respaldos');
  fs.mkdirSync(alternativa, { recursive: true });
  carpetaElegida = alternativa;
  console.warn(`[RESPALDO] Se usara la carpeta alternativa: ${alternativa}`);
  return alternativa;
}

/** Lista los respaldos del sistema, del mas nuevo al mas viejo. */
export function listarRespaldos(): Respaldo[] {
  const dir = carpetaRespaldos();
  return fs
    .readdirSync(dir)
    .filter((nombre) => PATRON.test(nombre))
    .map((nombre) => {
      const st = fs.statSync(path.join(dir, nombre));
      return { nombre, tamano: st.size, creado_en: st.mtime.toISOString() };
    })
    .sort((a, b) => b.nombre.localeCompare(a.nombre));
}

/** Borra los respaldos mas viejos y deja solo los ultimos `retencion`. */
export function aplicarRetencion(): string[] {
  const limite = Math.max(1, Math.floor(env.backupRetention));
  const dir = carpetaRespaldos();

  const archivos = fs
    .readdirSync(dir)
    .filter((nombre) => PATRON.test(nombre))
    .map((nombre) => ({ nombre, mtime: fs.statSync(path.join(dir, nombre)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);

  const sobrantes = archivos.slice(limite);
  for (const { nombre } of sobrantes) {
    try {
      fs.unlinkSync(path.join(dir, nombre));
    } catch (err: any) {
      console.warn(`[RESPALDO] No se pudo borrar ${nombre}: ${err?.message || err}`);
    }
  }
  return sobrantes.map((a) => a.nombre);
}

function marcaTiempo(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Crea un respaldo consistente en caliente. */
export async function crearRespaldo(usuarioId: number | null = null): Promise<Respaldo> {
  const dir = carpetaRespaldos();
  const base = `panaderia-${marcaTiempo()}`;

  let nombre = `${base}.db`;
  let sufijo = 2;
  while (fs.existsSync(path.join(dir, nombre))) {
    nombre = `${base}-${sufijo}.db`;
    sufijo += 1;
  }

  const destino = path.join(dir, nombre);
  await getDb().backup(destino);

  const st = fs.statSync(destino);
  const respaldo: Respaldo = {
    nombre,
    tamano: st.size,
    creado_en: st.mtime.toISOString(),
  };

  const borrados = aplicarRetencion();
  if (borrados.length) {
    console.log(`[RESPALDO] Retencion: se borraron ${borrados.length} respaldo(s) viejo(s).`);
  }

  try {
    auditar(usuarioId, 'RESPALDO_CREADO', 'sistema', null, null, {
      archivo: nombre,
      bytes: st.size,
      carpeta: dir,
    });
  } catch (err: any) {
    // Si la auditoria falla, el respaldo ya esta hecho: no se invalida.
    console.warn(`[RESPALDO] No se pudo auditar: ${err?.message || err}`);
  }

  return respaldo;
}

/** Resuelve de forma segura la ruta de un respaldo para descargarlo. */
export function rutaRespaldo(nombre: string): string {
  if (!PATRON.test(nombre)) {
    throw badRequest('Nombre de respaldo invalido');
  }

  const dir = path.resolve(carpetaRespaldos());
  const archivo = path.resolve(dir, nombre);

  if (path.dirname(archivo) !== dir) {
    throw badRequest('Ruta de respaldo no permitida');
  }
  if (!fs.existsSync(archivo)) {
    throw noEncontrado('El respaldo no existe');
  }
  return archivo;
}

/** Estado completo para el panel de administracion. */
export function estadoRespaldos(): EstadoRespaldos {
  const respaldos = listarRespaldos();
  const ultimo = respaldos[0] ?? null;
  const horas = ultimo
    ? Math.round(((Date.now() - new Date(ultimo.creado_en).getTime()) / 3600000) * 10) / 10
    : null;

  return {
    carpeta: carpetaRespaldos(),
    retencion: Math.max(1, Math.floor(env.backupRetention)),
    automatico: env.backupAuto,
    hora: env.backupHora,
    dias: env.backupDias,
    proximo: env.backupAuto ? proximoRespaldo().toISOString() : null,
    ultimo,
    horas_sin_respaldo: horas,
    respaldos,
  };
}

/* ================= Respaldo automatico cada N dias ================= */

function horaRespaldo(): { h: number; m: number } {
  const m = /^(\d{1,2}):(\d{2})$/.exec((env.backupHora || '').trim());
  if (!m) return { h: 8, m: 0 };
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return { h: 8, m: 0 };
  return { h, m: min };
}

function conHora(fecha: Date, h: number, m: number): Date {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate(), h, m, 0, 0);
}

/**
 * Momento del proximo respaldo automatico.
 * Se cuenta desde el ultimo respaldo: su fecha + BACKUP_DIAS dias a la hora
 * configurada. Si el servidor estuvo apagado varios dias, salta al siguiente
 * turno que quede en el futuro (no crea varios respaldos de golpe).
 */
export function proximoRespaldo(ahora = new Date()): Date {
  const { h, m } = horaRespaldo();
  const ultimo = listarRespaldos()[0];

  if (!ultimo) {
    const hoy = conHora(ahora, h, m);
    if (hoy.getTime() > ahora.getTime()) return hoy;
    const manana = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate() + 1, h, m, 0, 0);
    return manana;
  }

  const base = new Date(ultimo.creado_en);
  let objetivo = new Date(base.getFullYear(), base.getMonth(), base.getDate() + env.backupDias, h, m, 0, 0);
  while (objetivo.getTime() <= ahora.getTime()) {
    objetivo = new Date(
      objetivo.getFullYear(),
      objetivo.getMonth(),
      objetivo.getDate() + env.backupDias,
      h,
      m,
      0,
      0
    );
  }
  return objetivo;
}

/** true si no hay respaldos o si ya paso la fecha en que tocaba el siguiente. */
function respaldoVencido(ahora = new Date()): boolean {
  const ultimo = listarRespaldos()[0];
  if (!ultimo) return true;

  const { h, m } = horaRespaldo();
  const base = new Date(ultimo.creado_en);
  const vence = new Date(base.getFullYear(), base.getMonth(), base.getDate() + env.backupDias, h, m, 0, 0);
  return ahora.getTime() >= vence.getTime();
}

/**
 * Al arrancar el servidor: si no hay respaldos o el ultimo ya vencio, crea uno.
 * Cubre los dias en que la panaderia estuvo cerrada o el equipo apagado.
 */
async function respaldoPendiente(): Promise<void> {
  try {
    if (!respaldoVencido()) return;

    const r = await crearRespaldo(null);
    console.log(`[RESPALDO] Creado al iniciar el servidor (estaba vencido): ${r.nombre}`);
  } catch (err: any) {
    console.error(`[RESPALDO] No se pudo crear el respaldo pendiente: ${err?.message || err}`);
  }
}

function programarSiguiente(): void {
  const espera = Math.max(1000, proximoRespaldo().getTime() - Date.now());
  const temporizador = setTimeout(async () => {
    try {
      const r = await crearRespaldo(null);
      console.log(`[RESPALDO] Automatico creado: ${r.nombre}`);
      programarSiguiente();
    } catch (err: any) {
      console.error(`[RESPALDO] Fallo el respaldo automatico: ${err?.message || err}`);
      // Reintenta en 15 minutos para no insistir en bucle si el disco falla.
      const reintento = setTimeout(programarSiguiente, 15 * 60 * 1000);
      reintento.unref?.();
    }
  }, espera);

  // No impide que el proceso termine si se apaga el servidor.
  temporizador.unref?.();
}

/**
 * Arranca el respaldo automatico mientras el servidor este encendido.
 * Se controla con BACKUP_AUTO=1 (activo) / 0 (desactivado), BACKUP_DIAS y BACKUP_HORA.
 */
export function iniciarRespaldoAutomatico(): void {
  if (!env.backupAuto) {
    console.log('[RESPALDO] Automatico desactivado (BACKUP_AUTO=0).');
    return;
  }

  const { h, m } = horaRespaldo();
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  console.log(
    `[RESPALDO] Automatico cada ${env.backupDias} dia(s) a las ${hh}:${mm} | carpeta: ${carpetaRespaldos()} | retencion: ${Math.max(1, Math.floor(env.backupRetention))}`
  );

  // Revision de "respaldo pendiente" un minuto despues de arrancar.
  const revision = setTimeout(() => {
    void respaldoPendiente();
  }, 60_000);
  revision.unref?.();

  programarSiguiente();
}
