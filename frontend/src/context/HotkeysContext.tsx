import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from './AuthContext';

export interface Hotkey {
  id?: number;
  accion: string;
  tecla: string;
  descripcion: string;
  grupo: string;
  activo: number;
  actualizado_en?: string;
}

type CambioHotkey = { accion: string; tecla: string; activo?: number };

interface HotkeysContextType {
  hotkeys: Hotkey[];
  cargando: boolean;
  cargado: boolean;
  puedeEditar: boolean;
  recargar: () => Promise<void>;
  guardar: (cambios: CambioHotkey[]) => Promise<void>;
  restablecer: () => Promise<void>;
  tecla: (accion: string) => string | null;
  etiqueta: (accion: string) => string;
}

/** Valores de respaldo para que el POS responda mientras carga la configuracion. */
export const HOTKEYS_RESPALDO: Hotkey[] = [
  { accion: 'cobrar', tecla: 'C', descripcion: 'Abrir el cobro y solicitar la cedula del cliente', grupo: 'Ventas', activo: 1 },
  { accion: 'buscar_producto', tecla: 'F2', descripcion: 'Ir al buscador de productos', grupo: 'Ventas', activo: 1 },
  { accion: 'escanear_codigo', tecla: 'F3', descripcion: 'Enfocar el campo para escanear codigos de barras', grupo: 'Ventas', activo: 1 },
  { accion: 'imprimir_ticket', tecla: 'F8', descripcion: 'Imprimir o reimprimir la ultima factura', grupo: 'Ventas', activo: 1 },
  { accion: 'pago_efectivo', tecla: '1', descripcion: 'Seleccionar pago en efectivo', grupo: 'Pagos', activo: 1 },
  { accion: 'pago_tarjeta', tecla: '2', descripcion: 'Seleccionar pago con tarjeta', grupo: 'Pagos', activo: 1 },
  { accion: 'pago_transferencia', tecla: '3', descripcion: 'Seleccionar pago por transferencia', grupo: 'Pagos', activo: 1 },
  { accion: 'pago_movil', tecla: '4', descripcion: 'Seleccionar pago movil', grupo: 'Pagos', activo: 1 },
  { accion: 'pago_mixto', tecla: '5', descripcion: 'Seleccionar pago efectivo + tarjeta', grupo: 'Pagos', activo: 1 },
  { accion: 'ayuda', tecla: 'F1', descripcion: 'Mostrar la ayuda de atajos en el POS', grupo: 'Interfaz', activo: 1 },
];

const TECLAS_ESPECIALES: Record<string, string> = {
  Escape: 'Esc',
  Enter: 'Enter',
  Delete: 'Supr',
  Backspace: 'Retroceso',
  ' ': 'Espacio',
};

export function formatearTecla(tecla?: string | null): string {
  if (!tecla) return '';
  return TECLAS_ESPECIALES[tecla] ?? tecla;
}

/**
 * Normaliza una tecla del navegador a la forma que guarda el backend.
 * Devuelve null para teclas que no deben usarse como atajo global.
 */
export function normalizarTeclaEvento(e: KeyboardEvent | React.KeyboardEvent): string | null {
  if (e.ctrlKey || e.altKey || e.metaKey) return null;
  const k = e.key;
  if (/^F(?:[1-9]|1[0-2])$/i.test(k)) return k.toUpperCase();
  if (k.length === 1 && /^[a-z0-9]$/i.test(k)) return k.toUpperCase();
  return null;
}

const HotkeysContext = createContext<HotkeysContextType>({} as HotkeysContextType);

export function HotkeysProvider({ children }: { children: React.ReactNode }) {
  const { token, usuario } = useAuth();
  const [hotkeys, setHotkeys] = useState<Hotkey[]>([]);
  const [cargando, setCargando] = useState(false);
  const [cargado, setCargado] = useState(false);

  const puedeEditar = usuario?.rol === 'admin' || usuario?.rol === 'supervisor';
  const listaBase = hotkeys.length ? hotkeys : HOTKEYS_RESPALDO;

  async function recargar() {
    if (!token) return;
    setCargando(true);
    try {
      const r = await api.get('/hotkeys');
      setHotkeys(r.data?.data || []);
      setCargado(true);
    } catch {
      // Si falla, el POS sigue usando los valores de respaldo.
    } finally {
      setCargando(false);
    }
  }

  useEffect(() => {
    if (token) {
      void recargar();
    } else {
      setHotkeys([]);
      setCargado(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function guardar(cambios: CambioHotkey[]) {
    const r = await api.put('/hotkeys', { hotkeys: cambios });
    setHotkeys(r.data?.data || []);
    setCargado(true);
  }

  async function restablecer() {
    const r = await api.post('/hotkeys/restablecer');
    setHotkeys(r.data?.data || []);
    setCargado(true);
  }

  function tecla(accion: string): string | null {
    const encontrada = listaBase.find((h) => h.accion === accion);
    if (!encontrada) return null;
    return encontrada.activo ? encontrada.tecla : null;
  }

  function etiqueta(accion: string) {
    return formatearTecla(tecla(accion));
  }

  return (
    <HotkeysContext.Provider
      value={{
        hotkeys: listaBase,
        cargando,
        cargado,
        puedeEditar,
        recargar,
        guardar,
        restablecer,
        tecla,
        etiqueta,
      }}
    >
      {children}
    </HotkeysContext.Provider>
  );
}

export const useHotkeys = () => useContext(HotkeysContext);
