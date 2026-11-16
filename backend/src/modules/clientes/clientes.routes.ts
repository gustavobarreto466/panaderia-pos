import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import { asyncHandler, noEncontrado, ok, validar } from '../../utils/http';
import {
  actualizarCliente,
  buscarClientePorCedula,
  crearCliente,
  desactivarCliente,
  listarClientes,
  obtenerCliente,
} from './clientes.service';

const router = Router();
router.use(requiereAuth);

const clienteSchema = z.object({
  cedula: z.string().min(1, 'La cedula es obligatoria'),
  nombre: z.string().min(2, 'El nombre es obligatorio').max(80),
  apellido: z.string().min(2, 'El apellido es obligatorio').max(80),
  telefono: z.string().max(30).nullable().optional(),
  email: z.string().max(120).nullable().optional(),
  direccion: z.string().max(200).nullable().optional(),
  notas: z.string().max(500).nullable().optional(),
  activo: z.number().int().min(0).max(1).optional(),
});

/** GET /api/clientes?q=...&incluir_inactivos=1 */
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const resultado = listarClientes({
      q: (req.query.q as string) || undefined,
      incluirInactivos: req.query.incluir_inactivos === '1',
      limite: req.query.limite ? Number(req.query.limite) : undefined,
      offset: req.query.offset ? Number(req.query.offset) : undefined,
    });
    return ok(res, resultado.filas, { total: resultado.total });
  })
);

/** GET /api/clientes/cedula/V-12345678 -> busqueda exacta usada por el POS */
router.get(
  '/cedula/:cedula',
  asyncHandler(async (req, res) => {
    const cliente = buscarClientePorCedula(req.params.cedula);
    if (!cliente) throw noEncontrado('No hay un cliente registrado con esa cedula');
    return ok(res, cliente);
  })
);

/** GET /api/clientes/:id */
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    return ok(res, obtenerCliente(id));
  })
);

/**
 * POST /api/clientes
 * Lo usan las cajas cuando el cliente viene por primera vez.
 */
router.post(
  '/',
  asyncHandler(async (req, res) => {
    const datos = validar(clienteSchema, req.body);
    const cliente = crearCliente(datos, req.usuario!.sub);
    return ok(res, cliente);
  })
);

/** PUT /api/clientes/:id */
router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const datos = validar(clienteSchema.partial(), req.body);
    const cliente = actualizarCliente(Number(req.params.id), datos, req.usuario!.sub);
    return ok(res, cliente);
  })
);

/** DELETE /api/clientes/:id -> baja logica */
router.delete(
  '/:id',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const cliente = desactivarCliente(Number(req.params.id), req.usuario!.sub);
    return ok(res, cliente);
  })
);

export default router;
