import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import { asyncHandler, ok, validar } from '../../utils/http';
import {
  guardarHotkeys,
  listarHotkeys,
  restablecerHotkeys,
} from './hotkeys.service';

const router = Router();
router.use(requiereAuth);

/** GET /api/hotkeys -> atajos configurados (lectura para cualquier usuario). */
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    return ok(res, listarHotkeys());
  })
);

const hotkeysSchema = z.object({
  hotkeys: z
    .array(
      z.object({
        accion: z.string().min(1),
        tecla: z.string().min(1),
        activo: z.number().int().min(0).max(1).optional(),
      })
    )
    .min(1, 'Debe enviar al menos un atajo'),
});

/** PUT /api/hotkeys -> actualiza las teclas asignadas. */
router.put(
  '/',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(hotkeysSchema, req.body);
    return ok(res, guardarHotkeys(datos.hotkeys));
  })
);

/** POST /api/hotkeys/restablecer -> vuelve a los valores de fabrica. */
router.post(
  '/restablecer',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (_req, res) => {
    return ok(res, restablecerHotkeys());
  })
);

export default router;
