import { NextFunction, Request, Response } from 'express';

/** Error de aplicacion con codigo HTTP. */
export class ErrorApp extends Error {
  status: number;
  codigo: string;
  detalles?: unknown;

  constructor(mensaje: string, status = 400, codigo = 'ERROR_APP', detalles?: unknown) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
    this.detalles = detalles;
  }
}

/** 400 - datos invalidos */
export const badRequest = (m: string, d?: unknown) => new ErrorApp(m, 400, 'DATOS_INVALIDOS', d);
/** 401 - no autenticado */
export const noAutorizado = (m = 'Debe iniciar sesion') => new ErrorApp(m, 401, 'NO_AUTORIZADO');
/** 403 - rol sin permisos */
export const prohibido = (m = 'No tiene permisos para esta accion') => new ErrorApp(m, 403, 'SIN_PERMISOS');
/** 404 - no existe */
export const noEncontrado = (m = 'Recurso no encontrado') => new ErrorApp(m, 404, 'NO_ENCONTRADO');
/** 409 - conflicto de concurrencia */
export const conflicto = (m: string, d?: unknown) => new ErrorApp(m, 409, 'CONFLICTO', d);

/** Envoltura async para propagar errores de rutas async. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

/** Respuesta estandar de exito. */
export const ok = <T>(res: Response, data: T, extra?: Record<string, unknown>) =>
  res.json({ ok: true, data, ...(extra || {}) });

/** Middleware central de errores. */
export function manejadorErrores(
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const status = err?.status || 500;
  const codigo = err?.codigo || 'ERROR_INTERNO';

  if (status >= 500) {
    console.error('[ERROR]', err);
  }

  res.status(status).json({
    ok: false,
    error: {
      codigo,
      mensaje: err?.message || 'Error interno del servidor',
      detalles: err?.detalles,
    },
  });
}

/** Convierte los errores de validacion de zod en ErrorApp. */
export function validar<T>(
  schema: {
    safeParse: (v: unknown) => {
      success: boolean;
      data?: T;
      error?: { issues: { path: (string | number)[]; message: string }[] };
    };
  },
  dato: unknown
): T {
  const resultado = schema.safeParse(dato);
  if (!resultado.success) {
    const detalle = (resultado.error?.issues ?? []).map((i) => ({
      campo: i.path.join('.'),
      mensaje: i.message,
    }));
    throw badRequest('Datos invalidos', detalle);
  }
  return resultado.data as T;
}
