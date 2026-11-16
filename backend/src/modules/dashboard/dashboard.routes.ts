import { Router } from 'express';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import { actividadReciente, resumenDashboard, ventasRecientes } from './dashboard.service';
import { asyncHandler, ok } from '../../utils/http';

const router = Router();
router.use(requiereAuth, requiereRol('admin'));

/** GET /api/dashboard/resumen */
router.get(
  '/resumen',
  asyncHandler(async (_req, res) => {
    return ok(res, resumenDashboard());
  })
);

/** GET /api/dashboard/actividad */
router.get(
  '/actividad',
  asyncHandler(async (req, res) => {
    const limite = req.query.limite ? Number(req.query.limite) : 15;
    return ok(res, actividadReciente(limite));
  })
);

/** GET /api/dashboard/ventas-recientes */
router.get(
  '/ventas-recientes',
  asyncHandler(async (req, res) => {
    const limite = req.query.limite ? Number(req.query.limite) : 10;
    return ok(res, ventasRecientes(limite));
  })
);

export default router;
