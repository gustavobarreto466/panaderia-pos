import { getDb } from '../../db/database';
import { auditar } from '../catalogos/catalogos.service';
import { badRequest, conflicto, noEncontrado } from '../../utils/http';

/**
 * CLIENTES
 *
 * Registro unico por cedula. El POS busca al cliente por cedula al cobrar:
 *  - si existe, reutiliza sus datos;
 *  - si no existe, pide nombre y apellido para darlo de alta.
 *
 * La venta guarda una copia (snapshot) del nombre y la cedula para que el
 * ticket conserve los datos aunque el cliente se edite despues.
 */

export interface Cliente {
  id: number;
  cedula: string;
  nombre: string;
  apellido: string;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  notas: string | null;
  activo: number;
  creado_en: string;
  actualizado_en: string;
  version: number;
}

export interface ClienteInput {
  cedula: string;
  nombre: string;
  apellido: string;
  telefono?: string | null;
  email?: string | null;
  direccion?: string | null;
  notas?: string | null;
  activo?: number;
}

/** Deja la cedula en un formato unico: V-12345678, E-12345678, J-40123456... */
export function normalizarCedula(valor: string): string {
  const limpio = String(valor ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (!limpio) throw badRequest('La cedula es obligatoria');

  const partes = /^([VEJPG])?(\d{5,10})$/.exec(limpio);
  if (!partes) {
    throw badRequest('Cedula invalida. Use el formato V-12345678 o E-12345678');
  }
  return `${partes[1] ?? 'V'}-${partes[2]}`;
}

function textoRequerido(valor: string | undefined, campo: string): string {
  const limpio = String(valor ?? '').trim().replace(/\s+/g, ' ');
  if (limpio.length < 2) throw badRequest(`${campo} es obligatorio`);
  if (limpio.length > 80) throw badRequest(`${campo} no puede superar 80 caracteres`);
  return limpio;
}

function textoOpcional(valor: string | null | undefined, max: number): string | null {
  const limpio = String(valor ?? '').trim();
  if (!limpio) return null;
  if (limpio.length > max) throw badRequest(`El campo no puede superar ${max} caracteres`);
  return limpio;
}

function nombreCompleto(c: Pick<Cliente, 'nombre' | 'apellido'>): string {
  return `${c.nombre} ${c.apellido}`.trim().replace(/\s+/g, ' ');
}

/** Busca por cedula (normalizada). Devuelve null si no existe. */
export function buscarClientePorCedula(cedula: string): Cliente | null {
  const normalizada = normalizarCedula(cedula);
  const fila = getDb()
    .prepare('SELECT * FROM clientes WHERE cedula = ?')
    .get(normalizada) as Cliente | undefined;
  return fila ?? null;
}

export function obtenerCliente(id: number): Cliente {
  const fila = getDb().prepare('SELECT * FROM clientes WHERE id = ?').get(id) as
    | Cliente
    | undefined;
  if (!fila) throw noEncontrado(`Cliente ${id} no encontrado`);
  return fila;
}

export function listarClientes(opciones: {
  q?: string;
  incluirInactivos?: boolean;
  limite?: number;
  offset?: number;
} = {}): { filas: Cliente[]; total: number } {
  const db = getDb();
  const where: string[] = [];
  const params: any = {};

  if (!opciones.incluirInactivos) where.push('activo = 1');
  if (opciones.q?.trim()) {
    where.push('(cedula LIKE @q OR nombre LIKE @q OR apellido LIKE @q OR telefono LIKE @q)');
    params.q = `%${opciones.q.trim()}%`;
  }

  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = (
    db.prepare(`SELECT COUNT(*) AS n FROM clientes ${whereSql}`).get(params) as { n: number }
  ).n;

  const filas = db
    .prepare(
      `SELECT * FROM clientes ${whereSql}
       ORDER BY apellido, nombre
       LIMIT @limite OFFSET @offset`
    )
    .all({
      ...params,
      limite: Math.min(Math.max(opciones.limite ?? 100, 1), 500),
      offset: Math.max(opciones.offset ?? 0, 0),
    }) as Cliente[];

  return { filas, total };
}

export function crearCliente(input: ClienteInput, usuarioId?: number | null): Cliente {
  const db = getDb();
  const cedula = normalizarCedula(input.cedula);
  const nombre = textoRequerido(input.nombre, 'El nombre');
  const apellido = textoRequerido(input.apellido, 'El apellido');

  const existente = db
    .prepare('SELECT * FROM clientes WHERE cedula = ?')
    .get(cedula) as Cliente | undefined;
  if (existente) {
    throw conflicto('Ya existe un cliente registrado con esa cedula', { cliente: existente });
  }

  try {
    const info = db
      .prepare(
        `INSERT INTO clientes (cedula, nombre, apellido, telefono, email, direccion, notas, activo)
         VALUES (@cedula, @nombre, @apellido, @telefono, @email, @direccion, @notas, @activo)`
      )
      .run({
        cedula,
        nombre,
        apellido,
        telefono: textoOpcional(input.telefono, 30),
        email: textoOpcional(input.email, 120),
        direccion: textoOpcional(input.direccion, 200),
        notas: textoOpcional(input.notas, 500),
        activo: input.activo ?? 1,
      });

    const cliente = obtenerCliente(Number(info.lastInsertRowid));
    auditar(usuarioId ?? null, 'crear', 'cliente', cliente.id, null, cliente);
    return cliente;
  } catch (err: any) {
    // Dos cajas pueden intentar registrar la misma cedula a la vez.
    if (String(err?.code ?? '').startsWith('SQLITE_CONSTRAINT')) {
      const repetido = db
        .prepare('SELECT * FROM clientes WHERE cedula = ?')
        .get(cedula) as Cliente | undefined;
      if (repetido) {
        throw conflicto('Ya existe un cliente registrado con esa cedula', { cliente: repetido });
      }
    }
    throw err;
  }
}

export function actualizarCliente(
  id: number,
  input: Partial<ClienteInput>,
  usuarioId?: number | null
): Cliente {
  const db = getDb();
  const actual = obtenerCliente(id);

  const cedula = input.cedula ? normalizarCedula(input.cedula) : actual.cedula;
  if (cedula !== actual.cedula) {
    const repetido = db
      .prepare('SELECT id FROM clientes WHERE cedula = ? AND id <> ?')
      .get(cedula, id) as { id: number } | undefined;
    if (repetido) throw conflicto('Ya existe otro cliente con esa cedula');
  }

  const nombre = input.nombre !== undefined ? textoRequerido(input.nombre, 'El nombre') : actual.nombre;
  const apellido =
    input.apellido !== undefined ? textoRequerido(input.apellido, 'El apellido') : actual.apellido;

  db.prepare(
    `UPDATE clientes
        SET cedula = @cedula, nombre = @nombre, apellido = @apellido,
            telefono = @telefono, email = @email, direccion = @direccion,
            notas = @notas, activo = @activo
      WHERE id = @id`
  ).run({
    id,
    cedula,
    nombre,
    apellido,
    telefono: input.telefono !== undefined ? textoOpcional(input.telefono, 30) : actual.telefono,
    email: input.email !== undefined ? textoOpcional(input.email, 120) : actual.email,
    direccion:
      input.direccion !== undefined ? textoOpcional(input.direccion, 200) : actual.direccion,
    notas: input.notas !== undefined ? textoOpcional(input.notas, 500) : actual.notas,
    activo: input.activo ?? actual.activo,
  });

  const actualizado = obtenerCliente(id);
  auditar(usuarioId ?? null, 'actualizar', 'cliente', id, actual, actualizado);
  return actualizado;
}

/** Baja logica: conserva el historial de ventas que lo referencian. */
export function desactivarCliente(id: number, usuarioId?: number | null): Cliente {
  const actual = obtenerCliente(id);
  if (!actual.activo) return actual;
  const db = getDb();
  db.prepare('UPDATE clientes SET activo = 0 WHERE id = ?').run(id);
  const actualizado = obtenerCliente(id);
  auditar(usuarioId ?? null, 'eliminar', 'cliente', id, actual, actualizado);
  return actualizado;
}

/** Nombre que se guarda en la venta/ticket. */
export function nombreParaFactura(cliente: Cliente): string {
  return nombreCompleto(cliente);
}
