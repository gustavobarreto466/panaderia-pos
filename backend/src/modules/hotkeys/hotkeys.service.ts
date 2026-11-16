import { getDb } from '../../db/database';
import { ahoraUtc } from '../../utils/fechas';
import { badRequest, conflicto } from '../../utils/http';

/**
 * Atajos de teclado del punto de venta.
 *
 * La configuracion vive en la base de datos para que las 3 cajas de la LAN
 * usen exactamente los mismos atajos. La cajera solo necesita recordar teclas
 * simples; el administrador puede cambiarlas desde el modulo Hotkeys.
 */

export interface Hotkey {
  id: number;
  accion: string;
  tecla: string;
  descripcion: string;
  grupo: string;
  activo: number;
  actualizado_en: string;
}

export interface HotkeySeed {
  accion: string;
  tecla: string;
  descripcion: string;
  grupo: string;
}

export const HOTKEYS_DEFAULT: HotkeySeed[] = [
  {
    accion: 'cobrar',
    tecla: 'C',
    descripcion: 'Abrir el cobro y solicitar la cedula del cliente',
    grupo: 'Ventas',
  },
  {
    accion: 'buscar_producto',
    tecla: 'F2',
    descripcion: 'Ir al buscador de productos',
    grupo: 'Ventas',
  },
  {
    accion: 'escanear_codigo',
    tecla: 'F3',
    descripcion: 'Enfocar el campo para escanear codigos de barras',
    grupo: 'Ventas',
  },
  {
    accion: 'imprimir_ticket',
    tecla: 'F8',
    descripcion: 'Imprimir o reimprimir la ultima factura',
    grupo: 'Ventas',
  },
  {
    accion: 'pago_efectivo',
    tecla: '1',
    descripcion: 'Seleccionar pago en efectivo',
    grupo: 'Pagos',
  },
  {
    accion: 'pago_tarjeta',
    tecla: '2',
    descripcion: 'Seleccionar pago con tarjeta',
    grupo: 'Pagos',
  },
  {
    accion: 'pago_transferencia',
    tecla: '3',
    descripcion: 'Seleccionar pago por transferencia',
    grupo: 'Pagos',
  },
  {
    accion: 'pago_movil',
    tecla: '4',
    descripcion: 'Seleccionar pago movil',
    grupo: 'Pagos',
  },
  {
    accion: 'pago_mixto',
    tecla: '5',
    descripcion: 'Seleccionar pago efectivo + tarjeta',
    grupo: 'Pagos',
  },
  {
    accion: 'ayuda',
    tecla: 'F1',
    descripcion: 'Mostrar la ayuda de atajos en el POS',
    grupo: 'Interfaz',
  },
];

/** Teclas permitidas: letras, numeros y F1-F12. */
export function normalizarTecla(valor: unknown): string {
  const tecla = String(valor ?? '').trim().toUpperCase();
  if (!/^(?:[A-Z0-9]|F(?:[1-9]|1[0-2]))$/.test(tecla)) {
    throw badRequest('Tecla invalida. Use una letra, un numero o una tecla F1 a F12.');
  }
  return tecla;
}

/** Inserta los atajos que falten sin pisar los que el usuario ya configuro. */
export function sembrarHotkeys(): void {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO hotkeys (accion, tecla, descripcion, grupo)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(accion) DO NOTHING`
  );
  for (const h of HOTKEYS_DEFAULT) {
    stmt.run(h.accion, h.tecla, h.descripcion, h.grupo);
  }
}

export function listarHotkeys(): Hotkey[] {
  return getDb()
    .prepare(
      `SELECT *
       FROM hotkeys
       ORDER BY
         CASE grupo
           WHEN 'Ventas' THEN 1
           WHEN 'Pagos' THEN 2
           WHEN 'Interfaz' THEN 3
           ELSE 4
         END,
         id`
    )
    .all() as Hotkey[];
}

/**
 * Guarda los cambios de uno o varios atajos en una sola transaccion.
 * Valida que no haya dos acciones activas con la misma tecla.
 */
export function guardarHotkeys(
  cambios: { accion: string; tecla: string; activo?: number }[]
): Hotkey[] {
  const db = getDb();
  const actuales = listarHotkeys();
  const porAccion = new Map(actuales.map((h) => [h.accion, h]));
  const cambiosPorAccion = new Map<string, { tecla: string; activo?: number }>();

  for (const c of cambios) {
    if (!porAccion.has(c.accion)) {
      throw badRequest(`Atajo desconocido: ${c.accion}`);
    }
    if (cambiosPorAccion.has(c.accion)) {
      throw badRequest(`El atajo ${c.accion} viene repetido`);
    }
    cambiosPorAccion.set(c.accion, {
      tecla: normalizarTecla(c.tecla),
      activo: c.activo,
    });
  }

  const finales = actuales.map((h) => {
    const cambio = cambiosPorAccion.get(h.accion);
    if (!cambio) return h;
    return {
      ...h,
      tecla: cambio.tecla,
      activo: cambio.activo === undefined ? h.activo : cambio.activo,
    };
  });

  const usadas = new Map<string, string>();
  for (const h of finales) {
    if (!h.activo) continue;
    const anterior = usadas.get(h.tecla);
    if (anterior) {
      throw conflicto(
        `La tecla ${h.tecla} esta asignada a dos acciones. Corrija el atajo antes de guardar.`,
        { tecla: h.tecla, acciones: [anterior, h.accion] }
      );
    }
    usadas.set(h.tecla, h.accion);
  }

  const tx = db.transaction(() => {
    const stmt = db.prepare(
      `UPDATE hotkeys
          SET tecla = ?, activo = ?, actualizado_en = ?
        WHERE accion = ?`
    );
    for (const h of finales) {
      if (!cambiosPorAccion.has(h.accion)) continue;
      stmt.run(h.tecla, h.activo, ahoraUtc(), h.accion);
    }
  });
  tx();

  return listarHotkeys();
}

/** Restaura todos los atajos a los valores de fabrica. */
export function restablecerHotkeys(): Hotkey[] {
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO hotkeys (accion, tecla, descripcion, grupo, activo)
     VALUES (?, ?, ?, ?, 1)`
  );
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM hotkeys').run();
    for (const h of HOTKEYS_DEFAULT) {
      stmt.run(h.accion, h.tecla, h.descripcion, h.grupo);
    }
  });
  tx();
  return listarHotkeys();
}
