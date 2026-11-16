import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../../db/database';
import { firmarToken, requiereAuth } from '../../middleware/auth';
import { auditar } from '../catalogos/catalogos.service';
import { estadoMoneda } from '../moneda/moneda.service';
import { asyncHandler, badRequest, ok, noAutorizado, validar } from '../../utils/http';
import { ahoraUtc } from '../../utils/fechas';

const router = Router();

/* ------------------------------------------------------------------ */
/* POST /api/auth/login                                                */
/* ------------------------------------------------------------------ */
const loginSchema = z.object({
  usuario: z.string().min(2, 'El usuario es obligatorio'),
  password: z.string().min(1, 'La contrasena es obligatoria'),
  terminal: z.string().optional(),
});

/**
 * Cada terminal solo puede usarse con su cuenta asignada.
 * ADMIN -> cualquier usuario con rol admin.
 * CAJA-01 -> usuario caja1.
 * CAJA-02 -> usuario caja2.
 */
const TERMINALES: Record<
  string,
  { etiqueta: string; rol: 'admin' | 'cajero' | 'supervisor'; usuarios?: string[] }
> = {
  ADMIN: { etiqueta: 'Administrador', rol: 'admin' },
  'CAJA-01': { etiqueta: 'Caja 1', rol: 'cajero', usuarios: ['caja1'] },
  'CAJA-02': { etiqueta: 'Caja 2', rol: 'cajero', usuarios: ['caja2'] },
};

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const datos = validar(loginSchema, req.body);
    const db = getDb();

    const usuario = db
      .prepare('SELECT * FROM usuarios WHERE usuario = ?')
      .get(datos.usuario.toLowerCase().trim()) as any;

    if (!usuario || !usuario.activo) {
      throw noAutorizado('Usuario o contrasena incorrectos');
    }
    if (!bcrypt.compareSync(datos.password, usuario.password_hash)) {
      // Registro del intento fallido
      auditar(usuario.id, 'login_fallido', 'usuario', usuario.id, null, {
        ip: req.ip,
      });
      throw noAutorizado('Usuario o contrasena incorrectos');
    }

    let terminal: string | null = null;
    if (datos.terminal) {
      terminal = datos.terminal.trim().toUpperCase();
      const config = TERMINALES[terminal];
      if (!config) throw badRequest('La terminal seleccionada no es valida');

      const usuarioPermitido = !config.usuarios || config.usuarios.includes(usuario.usuario);
      if (usuario.rol !== config.rol || !usuarioPermitido) {
        auditar(usuario.id, 'login_rechazado', 'usuario', usuario.id, null, {
          ip: req.ip,
          terminal,
        });
        throw noAutorizado(
          `El usuario "${usuario.usuario}" no puede iniciar sesion en ${config.etiqueta}`
        );
      }
    }

    db.prepare('UPDATE usuarios SET ultimo_acceso = ? WHERE id = ?').run(ahoraUtc(), usuario.id);

    const token = firmarToken({
      sub: usuario.id,
      usuario: usuario.usuario,
      nombre: usuario.nombre,
      rol: usuario.rol,
      terminal,
    });

    auditar(usuario.id, 'login', 'usuario', usuario.id, null, { ip: req.ip });

    return ok(res, {
      token,
      usuario: {
        id: usuario.id,
        usuario: usuario.usuario,
        nombre: usuario.nombre,
        rol: usuario.rol,
      },
      moneda: estadoMoneda(),
    });
  })
);

/* ------------------------------------------------------------------ */
/* GET /api/auth/me                                                    */
/* ------------------------------------------------------------------ */
router.get(
  '/me',
  requiereAuth,
  asyncHandler(async (req, res) => {
    const db = getDb();
    const usuario = db
      .prepare('SELECT id, usuario, nombre, rol, activo, ultimo_acceso FROM usuarios WHERE id = ?')
      .get(req.usuario!.sub) as any;

    if (!usuario) throw noAutorizado('Usuario no encontrado');

    // El administrador ve si su PIN de anulacion esta configurado
    let pinConfigurado = false;
    if (usuario.rol === 'admin') {
      const admin = db.prepare('SELECT pin_anulacion FROM usuarios WHERE id = ?').get(usuario.id) as any;
      pinConfigurado = !!admin?.pin_anulacion;
    }

    return ok(res, {
      usuario,
      pin_anulacion_configurado: pinConfigurado,
      moneda: estadoMoneda(),
    });
  })
);

/* ------------------------------------------------------------------ */
/* POST /api/auth/pin  -> configurar / cambiar PIN de anulacion          */
/* ------------------------------------------------------------------ */
const pinSchema = z.object({
  pin_actual: z.string().optional(),
  pin_nuevo: z.string().min(4, 'El PIN debe tener al menos 4 digitos').max(12),
});

router.post(
  '/pin',
  requiereAuth,
  asyncHandler(async (req, res) => {
    const datos = validar(pinSchema, req.body);
    const db = getDb();

    const actual = db
      .prepare('SELECT * FROM usuarios WHERE id = ?')
      .get(req.usuario!.sub) as any;

    if (actual.pin_anulacion) {
      if (!datos.pin_actual || !bcrypt.compareSync(datos.pin_actual, actual.pin_anulacion)) {
        throw badRequest('El PIN actual no es correcto');
      }
    }

    const hash = bcrypt.hashSync(datos.pin_nuevo, 10);
    db.prepare('UPDATE usuarios SET pin_anulacion = ? WHERE id = ?').run(hash, actual.id);
    auditar(actual.id, 'actualizar', 'usuario', actual.id, null, { pin: 'configurado' });

    return ok(res, { mensaje: 'PIN de anulacion actualizado correctamente' });
  })
);

/* ------------------------------------------------------------------ */
/* POST /api/auth/cambiar-password                                      */
/* ------------------------------------------------------------------ */
const passwordSchema = z.object({
  password_actual: z.string().min(1),
  password_nuevo: z.string().min(5, 'La nueva contrasena debe tener al menos 5 caracteres'),
});

router.post(
  '/cambiar-password',
  requiereAuth,
  asyncHandler(async (req, res) => {
    const datos = validar(passwordSchema, req.body);
    const db = getDb();
    const usuario = db.prepare('SELECT * FROM usuarios WHERE id = ?').get(req.usuario!.sub) as any;

    if (!bcrypt.compareSync(datos.password_actual, usuario.password_hash)) {
      throw badRequest('La contrasena actual no es correcta');
    }
    db.prepare('UPDATE usuarios SET password_hash = ? WHERE id = ?').run(
      bcrypt.hashSync(datos.password_nuevo, 10),
      usuario.id
    );
    auditar(usuario.id, 'actualizar', 'usuario', usuario.id, null, { password: 'cambiada' });
    return ok(res, { mensaje: 'Contrasena actualizada' });
  })
);

export default router;
