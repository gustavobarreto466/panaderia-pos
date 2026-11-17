import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

/** Lee un valor numerico del entorno con valor por defecto. */
function num(clave: string, porDefecto: number): number {
  const v = process.env[clave];
  const n = v ? Number(v) : NaN;
  return Number.isFinite(n) ? n : porDefecto;
}

export const env = {
  /** Puerto HTTP del servidor (accesible desde la LAN). */
  puerto: num('PORT', 4000),
  /** Interfaz de escucha: 0.0.0.0 = accesible por todos los equipos de la red. */
  host: process.env.HOST || '0.0.0.0',

  /** Ruta del archivo SQLite. Debe vivir en el SERVIDOR. */
  dbPath: process.env.DB_PATH
    ? path.resolve(process.env.DB_PATH)
    : path.resolve(process.cwd(), 'data', 'panaderia.db'),

  /** Secreto para firmar los tokens JWT de sesion. */
  jwtSecret: process.env.JWT_SECRET || 'CAMBIAR-ESTE-SECRETO-EN-LAN',
  jwtExpires: process.env.JWT_EXPIRES || '12h',

  /** Monedas del sistema. */
  monedaBase: process.env.MONEDA_BASE || 'USD',
  monedaCobro: process.env.MONEDA_COBRO || 'VES',
  tasaCambioInicial: num('TASA_CAMBIO_INICIAL', 36.5),

  /** Directorio del build del frontend (se sirve estatico en modo produccion). */
  frontendDist: process.env.FRONTEND_DIST
    ? path.resolve(process.env.FRONTEND_DIST)
    : path.resolve(process.cwd(), '..', 'frontend', 'dist'),

  /** Directorio donde se guardan los SQL del esquema. */
  schemaDir: process.env.SCHEMA_DIR
    ? path.resolve(process.env.SCHEMA_DIR)
    : path.resolve(process.cwd(), '..', 'database'),

  /** Zona horaria usada para los reportes diarios. */
  timezone: process.env.TZ_APP || 'America/Caracas',

  /** Puerto por defecto de las impresoras termicas ESC/POS en red. */
  printerPort: num('PRINTER_PORT', 9100),

  /**
   * Carpeta de respaldos de la base. Por defecto C:\respaldos en Windows
   * (la misma que usa respaldar-base.ps1) o ./respaldos en otros sistemas.
   */
  backupDir: process.env.BACKUP_DIR
    ? path.resolve(process.env.BACKUP_DIR)
    : process.platform === 'win32'
      ? path.resolve('C:\\respaldos')
      : path.resolve(process.cwd(), 'respaldos'),
  /** Cuantos respaldos se conservan (los mas viejos se borran). */
  backupRetention: num('BACKUP_RETENCION', 30),
  /** Respaldo automatico mientras el servidor este encendido. */
  backupAuto: !['0', 'false', 'no'].includes((process.env.BACKUP_AUTO || '1').toLowerCase()),
  /** Cada cuantos dias se crea el respaldo automatico. */
  backupDias: Math.max(1, Math.floor(num('BACKUP_DIAS', 3))),
  /** Hora local del respaldo automatico (formato 24h, HH:MM). */
  backupHora: process.env.BACKUP_HORA || '08:00',

  nivelLog: process.env.LOG_LEVEL || 'info',
};

export type Env = typeof env;
