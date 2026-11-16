import { Response } from 'express';
import { getDb } from '../../db/database';

/**
 * Bus de eventos en memoria para sincronizacion en tiempo real (SSE).
 *
 * Cuando una caja registra una venta o un cambio de stock, el servidor
 * emite el evento y TODAS las otras PCs (suscritas via GET /api/eventos)
 * actualizan su vista al instante, sin recargar la pagina.
 */

interface ClienteSSE {
  id: number;
  res: Response;
  terminal: string;
}

let siguienteId = 1;
const clientes = new Map<number, ClienteSSE>();

/** Registra una conexion SSE abierta. */
export function suscribir(res: Response, terminal: string): number {
  const id = siguienteId++;
  clientes.set(id, { id, res, terminal });

  res.write(`: conectado al servidor POS\n\n`);
  res.write(`event: conectado\ndata: ${JSON.stringify({ id, terminal, ts: Date.now() })}\n\n`);

  const latido = setInterval(() => {
    try {
      res.write(`: ping\n\n`);
    } catch {
      limpiar(id);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(latido);
    limpiar(id);
  });

  return id;
}

/** Cierra y elimina una suscripcion. */
export function limpiar(id: number): void {
  const cliente = clientes.get(id);
  if (cliente) {
    try {
      cliente.res.end();
    } catch { /* la conexion ya estaba cerrada */ }
    clientes.delete(id);
  }
}

/** Numero de PCs conectadas en este momento. */
export const clientesConectados = (): number => clientes.size;

/** Envia un evento a todos los clientes conectados. */
export function emitir(tipo: string, payload: Record<string, unknown>, origen?: string): void {
  const cuerpo = `event: ${tipo}\ndata: ${JSON.stringify({ ...payload, ts: Date.now(), origen })}\n\n`;

  // Persistimos el evento (ventana corta) para que un cliente que se
  // reconecta pueda recuperar lo que se perdio durante la desconexion.
  try {
    getDb()
      .prepare('INSERT INTO eventos (tipo, payload, origen) VALUES (?, ?, ?)')
      .run(tipo, JSON.stringify(payload), origen ?? null);
    getDb()
      .prepare("DELETE FROM eventos WHERE id < (SELECT MAX(id) - 200 FROM eventos)")
      .run();
  } catch (e) {
    console.warn('[SSE] No se pudo persistir el evento:', e);
  }

  for (const cliente of clientes.values()) {
    try {
      cliente.res.write(cuerpo);
    } catch {
      clientes.delete(cliente.id);
    }
  }
}

/** Eventos recientes (para recuperar estado tras una reconexion). */
export function eventosRecientes(limite = 50): unknown[] {
  const filas = getDb()
    .prepare('SELECT tipo, payload, origen, creado_en FROM eventos ORDER BY id DESC LIMIT ?')
    .all(limite) as any[];
  return filas.map((f) => ({
    tipo: f.tipo,
    origen: f.origen,
    creado_en: f.creado_en,
    ...safeParse(f.payload),
  }));
}

function safeParse(json: string): Record<string, unknown> {
  try {
    return JSON.parse(json);
  } catch {
    return {};
  }
}
