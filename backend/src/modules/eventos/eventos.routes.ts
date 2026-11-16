import { Router } from 'express';
import { requiereAuth } from '../../middleware/auth';
import { eventosRecientes, suscribir } from './eventos.service';
import { asyncHandler, ok } from '../../utils/http';

const router = Router();

/**
 * GET /api/eventos  (Server-Sent Events)
 * Canal de sincronizacion en tiempo real entre las 3 PCs:
 * cuando una caja registra una venta o mueve stock, las otras reciben
 * el evento al instante y actualizan su pantalla sin recargar.
 */
router.get(
  '/',
  requiereAuth,
  asyncHandler(async (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();

    const terminal = (req.query.terminal as string) || req.usuario?.terminal || 'desconocida';
    suscribir(res, terminal);

    // Mantiene viva la conexion
    req.on('close', () => {
      res.end();
    });
  })
);

/** GET /api/eventos/recientes -> eventos de la ultima hora (por si se perdio el SSE) */
router.get(
  '/recientes',
  requiereAuth,
  asyncHandler(async (_req, res) => {
    return ok(res, eventosRecientes(50));
  })
);

export default router;
