import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import {
  alertasStock,
  listarInventario,
  listarMovimientos,
  registrarMovimiento,
  valorInventario,
} from './inventario.service';
import { asyncHandler, ok, validar } from '../../utils/http';

const router = Router();
router.use(requiereAuth);

/**
 * GET /api/inventario
 * Lista con: codigo, descripcion, precio costo, precio venta,
 * items existentes, % IVA, valor USD, proveedor, marca.
 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = req.query;
    const resultado = listarInventario({
      q: (q.q as string) || undefined,
      categoria_id: q.categoria_id ? Number(q.categoria_id) : undefined,
      proveedor_id: q.proveedor_id ? Number(q.proveedor_id) : undefined,
      marca_id: q.marca_id ? Number(q.marca_id) : undefined,
      solo_stock_bajo: q.solo_stock_bajo === '1' || q.solo_stock_bajo === 'true',
      solo_activos: q.solo_activos !== '0',
      incluir_sin_control: q.incluir_sin_control === '1' || q.incluir_sin_control === 'true',
      limite: q.limite ? Number(q.limite) : undefined,
      offset: q.offset ? Number(q.offset) : undefined,
    });
    return ok(res, resultado.filas, { total: resultado.total });
  })
);

/** GET /api/inventario/resumen */
router.get(
  '/resumen',
  asyncHandler(async (_req, res) => {
    return ok(res, valorInventario());
  })
);

/** GET /api/inventario/alertas */
router.get(
  '/alertas',
  asyncHandler(async (_req, res) => {
    const alertas = alertasStock();
    return ok(res, alertas, { total: alertas.length });
  })
);

/** GET /api/inventario/movimientos */
router.get(
  '/movimientos',
  asyncHandler(async (req, res) => {
    const q = req.query;
    const resultado = listarMovimientos({
      producto_id: q.producto_id ? Number(q.producto_id) : undefined,
      tipo: (q.tipo as string) || undefined,
      desde: (q.desde as string) || undefined,
      hasta: (q.hasta as string) || undefined,
      usuario_id: q.usuario_id ? Number(q.usuario_id) : undefined,
      limite: q.limite ? Number(q.limite) : undefined,
      offset: q.offset ? Number(q.offset) : undefined,
    });
    return ok(res, resultado.filas, { total: resultado.total });
  })
);

const movimientoSchema = z.object({
  producto_id: z.number().int().positive(),
  tipo: z.enum(['entrada', 'salida', 'ajuste', 'merma', 'devolucion']),
  cantidad: z.number().positive('La cantidad debe ser mayor que cero'),
  costo_unitario_usd: z.number().min(0).optional(),
  precio_venta_usd: z.number().min(0).optional(),
  proveedor_id: z.number().int().nullable().optional(),
  referencia: z.string().nullable().optional(),
  nota: z.string().nullable().optional(),
  version_esperada: z.number().int().optional(),
});

/**
 * POST /api/inventario/movimientos
 * Registra entrada / salida / ajuste de mercancia.
 */
router.post(
  '/movimientos',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(movimientoSchema, req.body);
    const movimiento = registrarMovimiento(datos as any, req.usuario!.sub);
    return ok(res, movimiento);
  })
);

/**
 * POST /api/inventario/movimientos/rapido
 * Movimiento rapido desde el POS (solo cajero): suma o resta stock.
 */
const rapidoSchema = z.object({
  producto_id: z.number().int().positive(),
  cantidad: z.number().positive(),
  tipo: z.enum(['entrada', 'salida']).default('entrada'),
  nota: z.string().nullable().optional(),
});

router.post(
  '/movimientos/rapido',
  asyncHandler(async (req, res) => {
    const datos = validar(rapidoSchema, req.body);
    const movimiento = registrarMovimiento(
      {
        producto_id: datos.producto_id,
        tipo: datos.tipo,
        cantidad: datos.cantidad,
        nota: datos.nota ?? 'Ajuste rapido desde el POS',
      },
      req.usuario!.sub
    );
    return ok(res, movimiento);
  })
);

export default router;
