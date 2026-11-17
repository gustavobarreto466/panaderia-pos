import { Router } from 'express';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import { asyncHandler, ok } from '../../utils/http';
import { crearRespaldo, estadoRespaldos, rutaRespaldo } from './respaldos.service';

/**
 * Panel de respaldos: listar, crear y descargar.
 * Solo el administrador. La restauracion NO se automatiza: se hace a mano
 * con el servidor detenido (ver docs/03-base-de-datos.md).
 */
const router = Router();
router.use(requiereAuth, requiereRol('admin'));

/** Estado + lista de respaldos. */
router.get('/', (_req, res) => {
  return ok(res, estadoRespaldos());
});

/** Crea un respaldo ahora (en caliente, sin detener las cajas). */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const respaldo = await crearRespaldo(req.usuario?.sub ?? null);
    return ok(res, respaldo, { mensaje: 'Respaldo creado' });
  })
);

/** Descarga un respaldo por nombre. */
router.get(
  '/:nombre',
  asyncHandler(async (req, res) => {
    const nombre = String(req.params.nombre ?? '');
    const archivo = rutaRespaldo(nombre);

    res.setHeader('Content-Type', 'application/vnd.sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(archivo);
  })
);

export default router;
