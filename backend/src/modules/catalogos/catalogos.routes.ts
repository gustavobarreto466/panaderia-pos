import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import { getDb } from '../../db/database';
import {
  actualizarProducto,
  auditar,
  buscarProductoPorCodigoBarras,
  crearProducto,
  eliminarProducto,
  listarProductos,
  obtenerProducto,
  validarMargen,
} from './catalogos.service';
import { asyncHandler, ok, validar } from '../../utils/http';

const router = Router();
router.use(requiereAuth);

/* ===================== PRODUCTOS ===================== */

const productoSchema = z.object({
  codigo: z.string().optional(),
  codigo_barras: z.string().trim().max(64).nullable().optional(),
  descripcion: z.string().min(2, 'La descripcion es obligatoria'),
  categoria_id: z.number().int().nullable().optional(),
  marca_id: z.number().int().nullable().optional(),
  proveedor_id: z.number().int().nullable().optional(),
  tipo_venta: z.enum(['unidad', 'peso']).optional(),
  unidad_medida: z.string().optional(),
  precio_costo_usd: z.number().min(0),
  precio_venta_usd: z.number().min(0),
  iva_pct: z.number().min(0).max(100).optional(),
  stock_actual: z.number().min(0).optional(),
  stock_minimo: z.number().min(0).optional(),
  stock_maximo: z.number().min(0).nullable().optional(),
  acceso_rapido: z.number().int().min(0).max(1).optional(),
  color: z.string().nullable().optional(),
  activo: z.number().int().min(0).max(1).optional(),
});

router.get(
  '/productos',
  asyncHandler(async (req, res) => {
    const q = req.query;
    const productos = listarProductos({
      q: (q.q as string) || undefined,
      categoria_id: q.categoria_id ? Number(q.categoria_id) : undefined,
      marca_id: q.marca_id ? Number(q.marca_id) : undefined,
      proveedor_id: q.proveedor_id ? Number(q.proveedor_id) : undefined,
      activo: q.activo !== undefined ? Number(q.activo) : undefined,
      acceso_rapido: q.acceso_rapido !== undefined ? Number(q.acceso_rapido) : undefined,
      stock_bajo: q.stock_bajo === '1' || q.stock_bajo === 'true',
      limite: q.limite ? Number(q.limite) : undefined,
      offset: q.offset ? Number(q.offset) : undefined,
    });
    return ok(res, productos);
  })
);

// Debe declararse antes de /productos/:id para que "codigo-barras" no se
// interprete como un id numerico.
router.get(
  '/productos/codigo-barras/:codigo',
  asyncHandler(async (req, res) => {
    return ok(res, buscarProductoPorCodigoBarras(String(req.params.codigo ?? '')));
  })
);

router.get(
  '/productos/:id',
  asyncHandler(async (req, res) => {
    return ok(res, obtenerProducto(Number(req.params.id)));
  })
);

router.post(
  '/productos',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(productoSchema, req.body);
    validarMargen(datos.precio_costo_usd, datos.precio_venta_usd);
    const producto = crearProducto(datos as any, req.usuario!.sub);
    return ok(res, producto);
  })
);

router.put(
  '/productos/:id',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(productoSchema.partial(), req.body);
    const actual = obtenerProducto(Number(req.params.id));
    const costo = datos.precio_costo_usd ?? actual.precio_costo_usd;
    const venta = datos.precio_venta_usd ?? actual.precio_venta_usd;
    validarMargen(costo, venta);

    const producto = actualizarProducto(Number(req.params.id), datos as any, req.usuario!.sub);
    return ok(res, producto);
  })
);

router.delete(
  '/productos/:id',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const r = eliminarProducto(Number(req.params.id), req.usuario!.sub);
    return ok(res, {
      mensaje: r.desactivado
        ? 'El producto tiene ventas registradas: se desactivo en lugar de eliminarse'
        : 'Producto eliminado',
      desactivado: r.desactivado,
    });
  })
);

/* ===================== CATEGORIAS ===================== */

router.get(
  '/categorias',
  asyncHandler(async (req, res) => {
    const db = getDb();
    const filas = db
      .prepare(
        `SELECT c.*, (SELECT COUNT(*) FROM productos p WHERE p.categoria_id = c.id AND p.activo=1) AS productos
         FROM categorias c ORDER BY c.activo DESC, c.nombre`
      )
      .all();
    return ok(res, filas);
  })
);

const categoriaSchema = z.object({
  nombre: z.string().min(2),
  descripcion: z.string().optional().nullable(),
  color: z.string().optional(),
  icono: z.string().optional(),
  controla_stock: z.number().int().min(0).max(1).optional(),
  activo: z.number().int().min(0).max(1).optional(),
});

router.post(
  '/categorias',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(categoriaSchema, req.body);
    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO categorias (nombre, descripcion, color, icono, controla_stock, activo)
         VALUES (@nombre, @descripcion, @color, @icono, @controla_stock, @activo)`
      )
      .run({
        nombre: datos.nombre.trim(),
        descripcion: datos.descripcion ?? null,
        color: datos.color ?? '#2f6fed',
        icono: datos.icono ?? 'package',
        controla_stock: datos.controla_stock ?? 1,
        activo: datos.activo ?? 1,
      });
    auditar(req.usuario!.sub, 'crear', 'categoria', Number(info.lastInsertRowid), null, datos);
    return ok(res, db.prepare('SELECT * FROM categorias WHERE id = ?').get(info.lastInsertRowid));
  })
);

router.put(
  '/categorias/:id',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(categoriaSchema.partial(), req.body);
    const db = getDb();
    const campos = Object.keys(datos);
    if (!campos.length) return ok(res, db.prepare('SELECT * FROM categorias WHERE id = ?').get(req.params.id));
    const sets = campos.map((c) => `${c} = @${c}`).join(', ');
    db.prepare(`UPDATE categorias SET ${sets} WHERE id = @id`).run({ ...datos, id: Number(req.params.id) });
    auditar(req.usuario!.sub, 'actualizar', 'categoria', Number(req.params.id), null, datos);
    return ok(res, db.prepare('SELECT * FROM categorias WHERE id = ?').get(req.params.id));
  })
);

router.delete(
  '/categorias/:id',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    const usados = db
      .prepare('SELECT COUNT(*) AS n FROM productos WHERE categoria_id = ?')
      .get(Number(req.params.id)) as { n: number };
    if (usados.n > 0) {
      db.prepare('UPDATE categorias SET activo = 0 WHERE id = ?').run(Number(req.params.id));
      return ok(res, { mensaje: 'La categoria tiene productos: se desactivo', desactivado: true });
    }
    db.prepare('DELETE FROM categorias WHERE id = ?').run(Number(req.params.id));
    auditar(req.usuario!.sub, 'eliminar', 'categoria', Number(req.params.id), null, null);
    return ok(res, { mensaje: 'Categoria eliminada', desactivado: false });
  })
);

/* ===================== MARCAS ===================== */

router.get(
  '/marcas',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    return ok(
      res,
      db
        .prepare(
          `SELECT m.*, (SELECT COUNT(*) FROM productos p WHERE p.marca_id = m.id AND p.activo=1) AS productos
           FROM marcas m ORDER BY m.activo DESC, m.nombre`
        )
        .all()
    );
  })
);

const marcaSchema = z.object({
  nombre: z.string().min(2),
  activo: z.number().int().min(0).max(1).optional(),
});

router.post(
  '/marcas',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(marcaSchema, req.body);
    const db = getDb();
    const info = db
      .prepare('INSERT INTO marcas (nombre, activo) VALUES (?, ?)')
      .run(datos.nombre.trim(), datos.activo ?? 1);
    auditar(req.usuario!.sub, 'crear', 'marca', Number(info.lastInsertRowid), null, datos);
    return ok(res, db.prepare('SELECT * FROM marcas WHERE id = ?').get(info.lastInsertRowid));
  })
);

router.put(
  '/marcas/:id',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(marcaSchema.partial(), req.body);
    const db = getDb();
    db.prepare('UPDATE marcas SET nombre = COALESCE(@nombre, nombre), activo = COALESCE(@activo, activo) WHERE id = @id')
      .run({ ...datos, id: Number(req.params.id) });
    return ok(res, db.prepare('SELECT * FROM marcas WHERE id = ?').get(req.params.id));
  })
);

router.delete(
  '/marcas/:id',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    db.prepare('UPDATE productos SET marca_id = NULL WHERE marca_id = ?').run(Number(req.params.id));
    db.prepare('DELETE FROM marcas WHERE id = ?').run(Number(req.params.id));
    return ok(res, { mensaje: 'Marca eliminada' });
  })
);

/* ===================== PROVEEDORES ===================== */

router.get(
  '/proveedores',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    return ok(
      res,
      db
        .prepare(
          `SELECT pr.*, (SELECT COUNT(*) FROM productos p WHERE p.proveedor_id = pr.id AND p.activo=1) AS productos
           FROM proveedores pr ORDER BY pr.activo DESC, pr.nombre`
        )
        .all()
    );
  })
);

const proveedorSchema = z.object({
  nombre: z.string().min(2),
  rif: z.string().optional().nullable(),
  telefono: z.string().optional().nullable(),
  email: z.string().optional().nullable(),
  direccion: z.string().optional().nullable(),
  dias_pago: z.number().int().min(0).optional(),
  activo: z.number().int().min(0).max(1).optional(),
});

router.post(
  '/proveedores',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(proveedorSchema, req.body);
    const db = getDb();
    const info = db
      .prepare(
        `INSERT INTO proveedores (nombre, rif, telefono, email, direccion, dias_pago, activo)
         VALUES (@nombre, @rif, @telefono, @email, @direccion, @dias_pago, @activo)`
      )
      .run({
        nombre: datos.nombre.trim(),
        rif: datos.rif ?? null,
        telefono: datos.telefono ?? null,
        email: datos.email ?? null,
        direccion: datos.direccion ?? null,
        dias_pago: datos.dias_pago ?? 0,
        activo: datos.activo ?? 1,
      });
    auditar(req.usuario!.sub, 'crear', 'proveedor', Number(info.lastInsertRowid), null, datos);
    return ok(res, db.prepare('SELECT * FROM proveedores WHERE id = ?').get(info.lastInsertRowid));
  })
);

router.put(
  '/proveedores/:id',
  requiereRol('admin', 'supervisor'),
  asyncHandler(async (req, res) => {
    const datos = validar(proveedorSchema.partial(), req.body);
    const db = getDb();
    const campos = Object.keys(datos);
    if (campos.length) {
      const sets = campos.map((c) => `${c} = @${c}`).join(', ');
      db.prepare(`UPDATE proveedores SET ${sets} WHERE id = @id`).run({ ...datos, id: Number(req.params.id) });
    }
    auditar(req.usuario!.sub, 'actualizar', 'proveedor', Number(req.params.id), null, datos);
    return ok(res, db.prepare('SELECT * FROM proveedores WHERE id = ?').get(req.params.id));
  })
);

router.delete(
  '/proveedores/:id',
  requiereRol('admin'),
  asyncHandler(async (req, res) => {
    const db = getDb();
    db.prepare('UPDATE productos SET proveedor_id = NULL WHERE proveedor_id = ?').run(Number(req.params.id));
    db.prepare('DELETE FROM proveedores WHERE id = ?').run(Number(req.params.id));
    return ok(res, { mensaje: 'Proveedor eliminado' });
  })
);

/* ===================== TERMINALES ===================== */

router.get(
  '/terminales',
  requiereRol('admin'),
  asyncHandler(async (_req, res) => {
    const db = getDb();
    return ok(res, db.prepare('SELECT * FROM terminales ORDER BY nombre').all());
  })
);

export default router;
