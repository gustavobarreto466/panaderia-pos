import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth } from '../../middleware/auth';
import { abrirCaja, cajaAbierta, cerrarCaja, listarCajas, movimientosCaja, resumenCaja } from './caja.service';
import { asyncHandler, ok, validar } from '../../utils/http';

const router = Router();
router.use(requiereAuth);

/** GET /api/caja/estado  -> caja abierta actual + resumen del turno */
router.get(
  '/estado',
  asyncHandler(async (req, res) => {
    const caja = cajaAbierta(req.usuario!.sub);
    if (!caja) return ok(res, { abierta: false, caja: null, resumen: null });
    return ok(res, { abierta: true, caja, resumen: resumenCaja(caja.id) });
  })
);

/** POST /api/caja/abrir */
const abrirSchema = z.object({
  monto_inicial_usd: z.number().min(0),
  terminal_id: z.number().int().nullable().optional(),
});

router.post(
  '/abrir',
  asyncHandler(async (req, res) => {
    const datos = validar(abrirSchema, req.body);
    const caja = abrirCaja(req.usuario!.sub, datos.monto_inicial_usd, datos.terminal_id ?? null);
    return ok(res, caja);
  })
);

/** POST /api/caja/:id/cerrar */
const cerrarSchema = z.object({
  efectivo_contado_usd: z.number().min(0),
  notas: z.string().nullable().optional(),
});

router.post(
  '/:id/cerrar',
  asyncHandler(async (req, res) => {
    const datos = validar(cerrarSchema, req.body);
    const caja = cerrarCaja(
      Number(req.params.id),
      datos.efectivo_contado_usd,
      datos.notas ?? null,
      req.usuario!.sub
    );
    return ok(res, caja);
  })
);

/** GET /api/caja/:id/movimientos */
router.get(
  '/:id/movimientos',
  asyncHandler(async (req, res) => {
    return ok(res, movimientosCaja(Number(req.params.id)));
  })
);

/** GET /api/caja/historial */
router.get(
  '/historial',
  asyncHandler(async (_req, res) => {
    return ok(res, listarCajas());
  })
);

export default router;
