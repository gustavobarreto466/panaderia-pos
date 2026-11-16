import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Cambie esta URL por la IP del PC servidor de la panaderia.
 * Tambien puede definirse en el archivo .env de Expo:
 *   EXPO_PUBLIC_API_URL=http://192.168.1.10:4000/api
 */
export const API_BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://192.168.1.10:4000/api';

const TOKEN_KEY = 'panaderia_token';
const USER_KEY = 'panaderia_usuario';

export interface Usuario {
  id: number;
  usuario: string;
  nombre: string;
  rol: 'admin' | 'supervisor' | 'cajero';
}

export interface Producto {
  id: number;
  codigo: string | null;
  descripcion: string;
  precio_venta_usd: number;
  iva_pct: number;
  tipo_venta: 'unidad' | 'peso';
  unidad_medida: string;
  stock_actual: number;
  stock_minimo: number;
  categoria_nombre?: string | null;
  acceso_rapido?: number;
}

export interface Moneda {
  tasa: number;
  fecha: string;
  fuente?: string;
  precios_incluyen_iva?: boolean;
}

async function pedir<T>(ruta: string, opciones: RequestInit = {}): Promise<T> {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  const respuesta = await fetch(`${API_BASE}${ruta}`, {
    ...opciones,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(opciones.headers || {}),
    },
  });

  let cuerpo: any = null;
  try {
    cuerpo = await respuesta.json();
  } catch {
    cuerpo = null;
  }

  if (!respuesta.ok || cuerpo?.ok === false) {
    throw new Error(cuerpo?.error?.mensaje || `Error ${respuesta.status}`);
  }
  return cuerpo?.data as T;
}

export const api = {
  /* ---------- Sesion ---------- */
  async login(usuario: string, password: string, terminal = 'movil') {
    const datos = await pedir<{ token: string; usuario: Usuario; moneda: Moneda }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ usuario, password, terminal }),
    });
    await AsyncStorage.multiSet([
      [TOKEN_KEY, datos.token],
      [USER_KEY, JSON.stringify(datos.usuario)],
    ]);
    return datos;
  },

  async usuarioGuardado(): Promise<Usuario | null> {
    const guardado = await AsyncStorage.getItem(USER_KEY);
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    if (!guardado || !token) return null;
    return JSON.parse(guardado) as Usuario;
  },

  async cerrarSesion() {
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
  },

  /* ---------- Datos ---------- */
  productos: (q?: string) =>
    pedir<Producto[]>(`/catalogos/productos?activo=1${q ? `&q=${encodeURIComponent(q)}` : ''}`),

  inventario: (soloBajo = false) =>
    pedir<any[]>(`/inventario${soloBajo ? '?stock_bajo=1' : ''}`),

  resumen: () => pedir<any>('/dashboard/resumen'),

  tasa: () => pedir<Moneda>('/moneda/estado'),

  /* ---------- Venta ---------- */
  crearVenta: (cuerpo: unknown) =>
    pedir<{ venta: { id: number; numero: string; total_usd: number; total_ves: number } }>('/ventas', {
      method: 'POST',
      body: JSON.stringify(cuerpo),
    }),

  ticketUrl: async (ventaId: number, ancho: '58' | '80' = '80') => {
    const token = await AsyncStorage.getItem(TOKEN_KEY);
    return `${API_BASE}/ventas/${ventaId}/ticket?ancho=${ancho}&token=${token ?? ''}`;
  },
};
