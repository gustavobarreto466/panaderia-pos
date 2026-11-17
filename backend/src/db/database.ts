import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';

/**
 * Conexion unica a SQLite. Este proceso es el SERVIDOR de la red local:
 * la base de datos vive solo aqui y los otros 2 equipos son clientes HTTP.
 *
 * Modo WAL: permite lecturas concurrentes mientras se escribe, lo que
 * soporta las 3 cajas simultaneas sin bloquearse entre si.
 */

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  fs.mkdirSync(path.dirname(env.dbPath), { recursive: true });
  db = new Database(env.dbPath);

  // --- Configuracion de pragmas para concurrencia segura ---
  db.pragma('journal_mode = WAL');       // lectores no bloquean al escritor
  db.pragma('synchronous = NORMAL');     // balance durability/performance
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 8000');      // espera hasta 8s si la DB esta ocupada
  db.pragma('temp_store = MEMORY');

  aplicarEsquema(db);
  migrarEsquema(db);
  return db;
}

/** Crea las tablas si no existen (idempotente). */
function aplicarEsquema(db: Database.Database): void {
  const archivo = path.join(env.schemaDir, '01_esquema.sql');
  if (!fs.existsSync(archivo)) {
    console.warn(`[DB] No se encontro el esquema en ${archivo}; se usara la base actual.`);
    return;
  }
  const sql = fs.readFileSync(archivo, 'utf8');
  db.exec(sql);
}

/**
 * Ajustes incrementales para bases creadas con versiones anteriores.
 * `CREATE TABLE IF NOT EXISTS` no agrega columnas a tablas existentes, por eso
 * las migraciones se aplican aqui de forma idempotente.
 */
function migrarEsquema(db: Database.Database): void {
  const columnasVentas = db.prepare('PRAGMA table_info(ventas)').all() as { name: string }[];
  if (!columnasVentas.some((c) => c.name === 'cliente_id')) {
    db.exec(
      'ALTER TABLE ventas ADD COLUMN cliente_id INTEGER NULL REFERENCES clientes(id) ON DELETE SET NULL'
    );
  }
  db.exec('CREATE INDEX IF NOT EXISTS idx_ventas_cliente ON ventas(cliente_id)');

  // --- Codigo de barras del lector (opcional, unico por producto) ---
  const columnasProductos = db.prepare('PRAGMA table_info(productos)').all() as { name: string }[];
  if (!columnasProductos.some((c) => c.name === 'codigo_barras')) {
    db.exec('ALTER TABLE productos ADD COLUMN codigo_barras TEXT NULL');
  }
  // Normaliza valores vacios heredados para que el indice unico parcial
  // permita varios productos sin codigo de barras.
  db.prepare("UPDATE productos SET codigo_barras = NULL WHERE TRIM(COALESCE(codigo_barras, '')) = ''").run();
  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_productos_codigo_barras
       ON productos(codigo_barras COLLATE NOCASE)
       WHERE codigo_barras IS NOT NULL`
  );

  // --- Control de inventario por categoria ---
  // Las bases anteriores no tenian esta columna. Solo al crearla se marca
  // "Panes" como categoria sin control; si el usuario la cambia despues, la
  // migracion no vuelve a tocarla.
  const columnasCategorias = db.prepare('PRAGMA table_info(categorias)').all() as { name: string }[];
  if (!columnasCategorias.some((c) => c.name === 'controla_stock')) {
    db.exec('ALTER TABLE categorias ADD COLUMN controla_stock INTEGER NOT NULL DEFAULT 1');
    db.prepare(
      "UPDATE categorias SET controla_stock = 0 WHERE lower(trim(nombre)) = 'panes'"
    ).run();
  }
}

/**
 * Ejecuta una funcion dentro de una transaccion IMMEDIATE.
 * IMMEDIATE toma el candado de escritura al inicio, lo que garantiza que
 * dos cajas simultaneas NO puedan leer-modificar-escribir a la vez y generar
 * inventario negativo o numeros de factura duplicados.
 */
export function enTransaccion<T>(fn: () => T): T {
  const conn = getDb();
  const tx = conn.transaction(fn);
  return tx.immediate();
}

/** Igual que enTransaccion pero con reintentos ante SQLITE_BUSY. */
export function enTransaccionConReintentos<T>(fn: () => T, intentos = 5): T {
  let ultimoError: unknown;
  for (let i = 0; i < intentos; i++) {
    try {
      return enTransaccion(fn);
    } catch (err: any) {
      ultimoError = err;
      const esBusy =
        err?.code === 'SQLITE_BUSY' ||
        err?.code === 'SQLITE_BUSY_SNAPSHOT' ||
        /database is locked/i.test(err?.message || '');
      if (!esBusy) throw err;
      // Espera creciente: 20ms, 40ms, 80ms...
      const espera = 20 * Math.pow(2, i);
      const hasta = Date.now() + espera;
      while (Date.now() < hasta) { /* busy wait corto y bloqueante */ }
    }
  }
  throw ultimoError;
}

/** Cierra la conexion (solo en apagado ordenado). */
export function cerrarDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

/** Ruta absoluta del archivo SQLite (util para el panel de mantenimiento). */
export const rutaDb = env.dbPath;
