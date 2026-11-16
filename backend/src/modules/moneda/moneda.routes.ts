import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import {
  estadoMoneda,
  getConfig,
  historicoTasas,
  listarConfig,
  listarTasas,
  setConfig,
  upsertTasa,
} from './moneda.service';
import { asyncHandler, badRequest, ok, validar } from '../../utils/http';
import { hoyISO } from '../../utils/fechas';

const router = Router();
router.use(requiereAuth);

/** GET /api/moneda/estado -> moneda base, de cobro, tasa vigente y variacion */
router.get(
  '/estado',
  asyncHandler(async (_req, res) => {
    return ok(res, estadoMoneda());
  })
);

/** GET /api/moneda/tasas */
router.get(
  '/tasas',
  asyncHandler(async (req, res) => {
    const limite = req.query.limite ? Number(req.query.limite) : 60;
    return ok(res, listarTasas(limite));
  })
);

/** GET /api/moneda/historico */
router.get(
  '/historico',
  asyncHandler(async (req, res) => {
    const dias = req.query.dias ? Number(req.query.dias) : 30;
    return ok(res, historicoTasas(dias));
  })
);

/** POST /api/moneda/tasas -> registrar la tasa del dia (admin) */
const tasaSchema = z.object({
  fecha: z.string().optional(),
  usd_ves: z.number().positive('La tasa debe ser mayor que cero'),
  compra: z.number().positive().nullable().optional(),
  venta: z.number().positive().nullable().optional(),
  nota: z.string().nullable().optional(),
});

router.post(
  '/tasas',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(tasaSchema, req.body);
    const fecha = datos.fecha || hoyISO();
    const tasa = upsertTasa(
      fecha,
      datos.usd_ves,
      'manual',
      req.usuario!.sub,
      datos.nota ?? null,
      datos.compra ?? null,
      datos.venta ?? null
    );
    return ok(res, tasa);
  })
);

/* ===================== CONFIGURACION ===================== */

/** GET /api/moneda/config */
router.get(
  '/config',
  asyncHandler(async (_req, res) => {
    return ok(res, listarConfig());
  })
);

/** PUT /api/moneda/config */
const configSchema = z.object({
  clave: z.string().min(2),
  valor: z.string(),
  descripcion: z.string().optional(),
});

router.put(
  '/config',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const datos = validar(configSchema, req.body);
    if (datos.clave === 'TICKET_ANCHO' && !['58', '80'].includes(datos.valor)) {
      throw badRequest('El ancho de impresora debe ser 58 u 80 mm');
    }
    if (['TICKET_MOSTRAR_IVA', 'PRECIOS_INCLUYEN_IVA'].includes(datos.clave) && !['0', '1'].includes(datos.valor)) {
      throw badRequest('Este parametro solo admite 0 o 1');
    }
    setConfig(datos.clave, datos.valor, 'texto', datos.descripcion, req.usuario!.sub);
    return ok(res, { mensaje: 'Configuracion actualizada', valor: getConfig(datos.clave) });
  })
);

export default router;
