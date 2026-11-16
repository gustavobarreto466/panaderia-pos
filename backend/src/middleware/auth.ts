import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { getDb } from '../db/database';
import { JwtPayload, Rol } from '../types';
import { noAutorizado, prohibido } from '../utils/http';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: JwtPayload;
    }
  }
}

/**
 * Middleware: exige un token JWT valido.
 * El token se obtiene en POST /api/auth/login.
 */
export function requiereAuth(req: Request, _res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : (req.query.token as string);

  if (!token) {
    return next(noAutorizado('Falta el token de autenticacion'));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret) as unknown as JwtPayload;
    // Verificacion en vivo: si el usuario fue desactivado, el token deja de servir.
    const usuario = getDb()
      .prepare('SELECT id, rol, activo FROM usuarios WHERE id = ?')
      .get(payload.sub) as { id: number; rol: Rol; activo: number } | undefined;

    if (!usuario || !usuario.activo) {
      return next(noAutorizado('Usuario inactivo o inexistente'));
    }
    if (usuario.rol !== payload.rol) {
      payload.rol = usuario.rol; // el rol pudo cambiar: se actualiza en caliente
    }
    req.usuario = payload;
    next();
  } catch (err: any) {
    const mensaje =
      err?.name === 'TokenExpiredError'
        ? 'La sesion expiro, inicie sesion nuevamente'
        : 'Token de autenticacion invalido';
    next(noAutorizado(mensaje));
  }
}

/**
 * Middleware: exige uno de los roles indicados.
 * Uso: router.post('/', requiereAuth, requiereRol('admin'), handler)
 */
export function requiereRol(...roles: Rol[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.usuario) return next(noAutorizado());
    if (!roles.includes(req.usuario.rol)) {
      return next(prohibido(`Acceso restringido. Se requiere rol: ${roles.join(' o ')}`));
    }
    next();
  };
}

/** Firmar un token de sesion. */
export function firmarToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.jwtSecret, { expiresIn: env.jwtExpires } as jwt.SignOptions);
}
