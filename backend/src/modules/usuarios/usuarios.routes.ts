import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../../db/database';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import { auditar } from '../catalogos/catalogos.service';
import { asyncHandler, badRequest, noEncontrado, ok, validar } from '../../utils/http';

const router = Router();
router.use(requiereAuth, requiereRol('admin'));

const SELECT_USUARIOS = `
  SELECT id, usuario, nombre, rol, activo, ultimo_acceso, creado_en,
         CASE WHEN pin_anulacion IS NULL THEN 0 ELSE 1 END AS tiene_pin
    FROM usuarios`;

/* ===================== LISTAR ===================== */

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const db = getDb();
    return ok(res, db.prepare(`${SELECT_USUARIOS} ORDER BY activo DESC, nombre`).all());
  })
);

/* ===================== CREAR ===================== */

const nuevoSchema = z.object({
  usuario: z
    .string()
    .min(3, 'El usuario debe tener al menos 3 caracteres')
    .max(24)
    .regex(/^[a-zA-Z0-9._-]+$/, 'Solo letras, numeros, punto, guion y guion bajo'),
  nombre: z.string().min(2, 'El nombre es obligatorio'),
  password: z.string().min(5, 'La contrasena debe tener al menos 5 caracteres'),
  rol: z.enum(['admin', 'supervisor', 'cajero']),
  pin_anulacion: z.string().min(4).max(12).optional(),
  activo: z.number().int().min(0).max(1).optional(),
});

router.post(
  '/',
  asyncHandler(async (req, res) => {
    const datos = validar(nuevoSchema, req.body);
    const db = getDb();
    const login = datos.usuario.toLowerCase().trim();

    const existe = db.prepare('SELECT id FROM usuarios WHERE usuario = ?').get(login);
    if (existe) throw badRequest(`Ya existe un usuario con el login "${login}"`);

    const info = db
      .prepare(
        `INSERT INTO usuarios (usuario, nombre, password_hash, rol, pin_anulacion, activo)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(
        login,
        datos.nombre.trim(),
        bcrypt.hashSync(datos.password, 10),
        datos.rol,
        datos.pin_anulacion ? bcrypt.hashSync(datos.pin_anulacion, 10) : null,
        datos.activo ?? 1
      );

    const id = Number(info.lastInsertRowid);
    auditar(req.usuario!.sub, 'crear', 'usuario', id, null, {
      usuario: login,
      rol: datos.rol,
    });

    return ok(res, db.prepare(`${SELECT_USUARIOS} WHERE id = ?`).get(id));
  })
);

/* ===================== ACTUALIZAR ===================== */

const editarSchema = z.object({
  nombre: z.string().min(2, 'El nombre es obligatorio'),
  rol: z.enum(['admin', 'supervisor', 'cajero']),
  activo: z.number().int().min(0).max(1).optional(),
  password: z.string().min(5, 'La contrasena debe tener al menos 5 caracteres').optional(),
  pin_anulacion: z.string().min(4).max(12).nullable().optional(),
});

router.put(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const datos = validar(editarSchema, req.body);
    const db = getDb();

    const actual = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id) as any;
    if (!actual) throw noEncontrado('Usuario no encontrado');

    // No permitir que el administrador se quite a si mismo el rol o se desactive
    if (id === req.usuario!.sub && (datos.rol !== 'admin' || datos.activo === 0)) {
      throw badRequest('No puede quitarse el rol de administrador ni desactivar su propia cuenta');
    }

    // Debe quedar al menos un administrador activo
    if (actual.rol === 'admin' && (datos.rol !== 'admin' || datos.activo === 0)) {
      const otros = db
        .prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'admin' AND activo = 1 AND id <> ?")
        .get(id) as { n: number };
      if (otros.n === 0) throw badRequest('Debe existir al menos un administrador activo');
    }

    db.prepare(
      `UPDATE usuarios
          SET nombre = ?, rol = ?, activo = ?,
              password_hash = COALESCE(?, password_hash),
              pin_anulacion = CASE WHEN ? THEN ? ELSE pin_anulacion END
        WHERE id = ?`
    ).run(
      datos.nombre.trim(),
      datos.rol,
      datos.activo ?? actual.activo,
      datos.password ? bcrypt.hashSync(datos.password, 10) : null,
      datos.pin_anulacion !== undefined ? 1 : 0,
      datos.pin_anulacion ? bcrypt.hashSync(datos.pin_anulacion, 10) : null,
      id
    );

    auditar(req.usuario!.sub, 'actualizar', 'usuario', id, { rol: actual.rol, activo: actual.activo }, {
      rol: datos.rol,
      activo: datos.activo ?? actual.activo,
      password: datos.password ? 'cambiada' : undefined,
      pin: datos.pin_anulacion !== undefined ? 'actualizado' : undefined,
    });

    return ok(res, db.prepare(`${SELECT_USUARIOS} WHERE id = ?`).get(id));
  })
);

/* ===================== DESACTIVAR ===================== */

router.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();

    if (id === req.usuario!.sub) throw badRequest('No puede desactivar su propia cuenta');

    const actual = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(id) as any;
    if (!actual) throw noEncontrado('Usuario no encontrado');

    if (actual.rol === 'admin') {
      const otros = db
        .prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'admin' AND activo = 1 AND id <> ?")
        .get(id) as { n: number };
      if (otros.n === 0) throw badRequest('Debe existir al menos un administrador activo');
    }

    // Baja logica: las ventas historicas siguen apuntando al usuario
    db.prepare('UPDATE usuarios SET activo = 0 WHERE id = ?').run(id);
    auditar(req.usuario!.sub, 'desactivar', 'usuario', id, { activo: actual.activo }, { activo: 0 });

    return ok(res, { desactivado: true });
  })
);

export default router;
