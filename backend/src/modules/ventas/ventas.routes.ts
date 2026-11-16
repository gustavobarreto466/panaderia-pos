import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import {
  anularVenta,
  crearVenta,
  datosTicket,
  listarVentas,
  obtenerVentaCompleta,
} from './ventas.service';
import { imprimirEnRed, ticketEscPos, ticketHTML } from './ticket.service';
import { getDb } from '../../db/database';
import { asyncHandler, badRequest, ok, validar } from '../../utils/http';

const router = Router();
router.use(requiereAuth);

/* ===================== CREAR VENTA ===================== */

const ventaSchema = z.object({
  productos: z
    .array(
      z.object({
        producto_id: z.number().int().positive(),
        cantidad: z.number().positive('La cantidad debe ser mayor que cero'),
        descuento_pct: z.number().min(0).max(100).optional(),
        precio_unitario_usd: z.number().min(0).optional(),
      })
    )
    .min(1, 'La venta debe incluir al menos un producto'),
  pagos: z
    .array(
      z.object({
        metodo: z.enum(['efectivo', 'tarjeta', 'transferencia', 'pago_movil', 'punto_venta', 'credito']),
        monto_usd: z.number().min(0).optional(),
        monto_ves: z.number().min(0).optional(),
        recibido_usd: z.number().min(0).optional(),
        recibido_ves: z.number().min(0).optional(),
        referencia: z.string().nullable().optional(),
      })
    )
    .min(1, 'Debe registrar al menos una forma de pago'),
  cliente_id: z.number().int().positive().nullable().optional(),
  cliente: z.string().optional(),
  documento: z.string().nullable().optional(),
  tasa_cambio: z.number().positive().optional(),
  observaciones: z.string().nullable().optional(),
  idempotency_key: z.string().optional(),
  caja_id: z.number().int().nullable().optional(),
});

/**
 * POST /api/ventas
 * Registra la venta. Usa `idempotency_key` para evitar duplicados
 * cuando el cliente reintenta el envio (doble clic o reconexion).
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const datos = validar(ventaSchema, req.body);
    const resultado = crearVenta(datos as any, req.usuario!.sub, req.usuario!.terminal);
    return ok(res, resultado, { numero: resultado.venta.numero });
  })
);

/* ===================== LISTAR / VER ===================== */

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const q = req.query;
    const resultado = listarVentas({
      desde: (q.desde as string) || undefined,
      hasta: (q.hasta as string) || undefined,
      estado: (q.estado as string) || undefined,
      usuario_id: q.usuario_id ? Number(q.usuario_id) : undefined,
      cliente: (q.cliente as string) || undefined,
      q: (q.q as string) || undefined,
      limite: q.limite ? Number(q.limite) : undefined,
      offset: q.offset ? Number(q.offset) : undefined,
    });
    return ok(res, resultado.filas, { total: resultado.total });
  })
);

/* ===================== IMPRESORAS ===================== */
/* (van antes de /:id para que Express no las interprete como un id) */

router.get(
  '/impresoras/lista',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    return ok(res, db.prepare('SELECT * FROM impresoras ORDER BY nombre').all());
  })
);

const impresoraSchema = z.object({
  nombre: z.string().min(2, 'El nombre es obligatorio'),
  tipo: z.enum(['escpos', 'navegador']).optional(),
  direccion_ip: z.string().nullable().optional(),
  puerto: z.number().int().min(1).max(65535).optional(),
  ancho: z.enum(['58', '80']).optional(),
  copias: z.number().int().min(1).max(5).optional(),
  activa: z.number().int().min(0).max(1).optional(),
});

router.post(
  '/impresoras',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(impresoraSchema, req.body);
    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO impresoras (nombre, tipo, direccion_ip, puerto, ancho, copias, activa)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        datos.nombre,
        datos.tipo ?? (datos.direccion_ip ? 'escpos' : 'navegador'),
        datos.direccion_ip || null,
        datos.puerto ?? 9100,
        datos.ancho ?? '58',
        datos.copias ?? 1,
        datos.activa ?? 1
      );
    const fila = db.prepare('SELECT * FROM impresoras WHERE id = ?').get(info.lastInsertRowid);
    return ok(res, fila);
  })
);

router.put(
  '/impresoras/:id',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(impresoraSchema, req.body);
    const db = getDb();
    db.prepare(
      `UPDATE impresoras
          SET nombre = ?, tipo = ?, direccion_ip = ?, puerto = ?, ancho = ?, copias = ?, activa = ?
        WHERE id = ?`
    ).run(
      datos.nombre,
      datos.tipo ?? 'escpos',
      datos.direccion_ip || null,
      datos.puerto ?? 9100,
      datos.ancho ?? '58',
      datos.copias ?? 1,
      datos.activa ?? 1,
      Number(req.params.id)
    );
    return ok(res, db.prepare('SELECT * FROM impresoras WHERE id = ?').get(Number(req.params.id)));
  })
);

router.delete(
  '/impresoras/:id',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    db.prepare('DELETE FROM impresoras WHERE id = ?').run(Number(req.params.id));
    return ok(res, { eliminada: true });
  })
);

router.post(
  '/impresoras/probar',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const { direccion_ip, puerto } = req.body as { direccion_ip: string; puerto?: number };
    if (!direccion_ip) throw badRequest('Debe indicar la direccion IP de la impresora');
    // ESC @ + "TEST" -> solo para verificar conectividad
    const buffer = Buffer.concat([
      Buffer.from([0x1b, 0x40]),
      Buffer.from('PANADERIA POS - PRUEBA DE IMPRESION\n\n\n', 'latin1'),
      Buffer.from([0x1d, 0x56, 0x00]),
    ]);
    const r = await imprimirEnRed(direccion_ip, buffer, puerto ?? 9100);
    return ok(res, r);
  })
);

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw badRequest('El identificador de la venta no es valido');
    return ok(res, obtenerVentaCompleta(id));
  })
);

/* ===================== ANULAR ===================== */

const anularSchema = z.object({
  motivo: z.string().min(5, 'Debe indicar el motivo de la anulacion (minimo 5 caracteres)'),
  pin_admin: z.string().min(4, 'Debe indicar el PIN del administrador'),
});

/**
 * POST /api/ventas/:id/anular
 * Requiere rol admin + PIN de anulacion. Devuelve el stock al inventario.
 */
router.post(
  '/:id/anular',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const datos = validar(anularSchema, req.body);
    const resultado = anularVenta(Number(req.params.id), datos.motivo, req.usuario!.sub, datos.pin_admin);
    return ok(res, resultado);
  })
);

/* ===================== TICKETS ===================== */
/** GET /api/ventas/:id/ticket  -> HTML listo para imprimir (58 o 80 mm) */
router.get(
  '/:id/ticket',
  asyncHandler(async (req, res) => {
    const ancho = req.query.ancho === '80' ? '80' : req.query.ancho === '58' ? '58' : undefined;
    const html = ticketHTML(Number(req.params.id), ancho ? { ancho } : {});
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  })
);

/**
 * POST /api/ventas/:id/imprimir
 * Envia el ticket ESC/POS directo a la impresora termica de la red.
 * Body: { direccion_ip, puerto?, ancho?, copias? }
 */
const imprimirSchema = z.object({
  direccion_ip: z.string().min(7, 'Debe indicar la IP de la impresora'),
  puerto: z.number().int().min(1).max(65535).optional(),
  ancho: z.enum(['58', '80']).optional(),
  copias: z.number().int().min(1).max(5).optional(),
});

router.post(
  '/:id/imprimir',
  asyncHandler(async (req, res) => {
    const datos = validar(imprimirSchema, req.body);
    const copias = datos.copias ?? 1;

    let buffer = ticketEscPos(
      Number(req.params.id),
      datos.ancho ? { ancho: datos.ancho } : {}
    );
    if (copias > 1) buffer = Buffer.concat([buffer, ...Array(copias - 1).fill(buffer)]);

    const resultado = await imprimirEnRed(
      datos.direccion_ip,
      buffer,
      datos.puerto ?? 9100
    );
    return ok(res, resultado);
  })
);

/* ===================== IMPRESORAS ===================== */

export default router;
