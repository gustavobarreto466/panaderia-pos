/**
 * DEMO ESTATICA PARA VERCEL.
 *
 * Este archivo SOLO se carga cuando VITE_DEMO=1. Instala un adapter de axios
 * que responde con datos de ejemplo, deja entrar como administrador sin
 * password y simula tickets/exportaciones. No se conecta a ningun backend,
 * base de datos ni impresora. La compilacion normal de produccion no lo usa.
 */
import api from '../services/api';
import { LOGO_DATA_URI } from './logo';
import { HOTKEYS_RESPALDO } from '../context/HotkeysContext';

const TASA = 36.5;
const USUARIO_DEMO = { id: 1, usuario: 'admin', nombre: 'Administrador', rol: 'admin' } as const;
const TOKEN_DEMO = 'demo-token';

type Producto = {
  id: number;
  codigo: string;
  codigo_barras: string | null;
  descripcion: string;
  categoria_id: number | null;
  marca_id: number | null;
  proveedor_id: number | null;
  categoria_nombre: string | null;
  marca_nombre: string | null;
  proveedor_nombre: string | null;
  tipo_venta: 'unidad' | 'peso';
  unidad_medida: string;
  precio_costo_usd: number;
  precio_venta_usd: number;
  iva_pct: number;
  stock_actual: number;
  stock_minimo: number;
  controla_stock: number;
  acceso_rapido: number;
  activo: number;
};

type Venta = {
  id: number;
  factura_id: number;
  numero: string;
  fecha_local: string;
  fecha: string;
  cliente: string;
  cedula: string;
  cajero: string;
  usuario_id: number;
  metodos_pago: string;
  items: number;
  total_usd: number;
  total_ves: number;
  tasa_cambio: number;
  estado: 'completada' | 'anulada';
  motivo_anulacion?: string | null;
  detalle: any[];
};

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
const p2 = (n: number) => String(n).padStart(2, '0');
const esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** Fecha local (America/Caracas) sin sufijo Z, igual a la que guarda el backend. */
function fechaLocal(diasAtras = 0, hora = '10:30:00'): string {
  const d = new Date();
  d.setDate(d.getDate() - diasAtras);
  const [h, m, s] = hora.split(':').map(Number);
  d.setHours(h, m, s, 0);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(h)}:${p2(m)}:${p2(s)}`;
}

/* ------------------------------------------------------------------ */
/* Datos de ejemplo                                                     */
/* ------------------------------------------------------------------ */

const categorias = [
  { id: 1, nombre: 'Panadería', descripcion: 'Panes de elaboración diaria', color: '#d97706', icono: 'bi-bread', controla_stock: 0, activo: 1, productos: 6 },
  { id: 2, nombre: 'Pastelería', descripcion: 'Tortas, queques y dulces', color: '#db2777', icono: 'bi-cake2', controla_stock: 1, activo: 1, productos: 3 },
  { id: 3, nombre: 'Bebidas', descripcion: 'Jugos, refrescos y aguas', color: '#2563eb', icono: 'bi-cup-straw', controla_stock: 1, activo: 1, productos: 3 },
  { id: 4, nombre: 'Lácteos', descripcion: 'Leche, queso y yogurt', color: '#16a34a', icono: 'bi-milk', controla_stock: 1, activo: 1, productos: 2 },
];

const marcas = [
  { id: 1, nombre: 'Panamor', activo: 1 },
  { id: 2, nombre: 'Horno Real', activo: 1 },
  { id: 3, nombre: 'Fresca', activo: 1 },
  { id: 4, nombre: 'Andes', activo: 1 },
];

const proveedores = [
  { id: 1, nombre: 'Distribuidora Central', rif: 'J-12345678-9', telefono: '0212-555-0101', email: 'ventas@central.demo', direccion: 'Caracas', dias_pago: 15, activo: 1 },
  { id: 2, nombre: 'Molinos del Sur', rif: 'J-87654321-0', telefono: '0212-555-0202', email: 'pedidos@molinos.demo', direccion: 'Maracay', dias_pago: 30, activo: 1 },
  { id: 3, nombre: 'Lácteos Andes', rif: 'J-11223344-5', telefono: '0274-555-0303', email: 'contacto@andes.demo', direccion: 'Mérida', dias_pago: 15, activo: 1 },
];

type ProductoBase = [
  number, string, string, string, number, number, number,
  'unidad' | 'peso', string, number, number, number, number, number, number,
];
const productosBase: ProductoBase[] = [
  [1, 'PAN-001', '7790001000011', 'Pan francés', 1, 1, 2, 'unidad', 'UND', 0.18, 0.35, 16, 0, 0, 1],
  [2, 'PAN-002', '7790001000028', 'Pan de cebolla', 1, 1, 2, 'unidad', 'UND', 0.22, 0.45, 16, 0, 0, 1],
  [3, 'PAN-003', '7790001000035', 'Bagre relleno de queso', 1, 1, 2, 'unidad', 'UND', 0.45, 0.9, 16, 0, 0, 1],
  [4, 'PAN-004', '7790001000042', 'Croissant', 1, 2, 2, 'unidad', 'UND', 0.3, 0.6, 16, 0, 0, 1],
  [5, 'PAN-005', '7790001000059', 'Empanada de jamón', 1, 2, 2, 'unidad', 'UND', 0.55, 1.1, 16, 0, 0, 1],
  [6, 'PAN-006', '7790001000066', 'Pan dulce', 1, 2, 2, 'unidad', 'UND', 0.28, 0.55, 16, 0, 0, 1],
  [7, 'PAS-001', '7790002000017', 'Torta de chocolate (porción)', 2, 2, 1, 'unidad', 'UND', 1.2, 2.5, 16, 12, 4, 1],
  [8, 'PAS-002', '7790002000024', 'Brownie', 2, 2, 1, 'unidad', 'UND', 0.85, 1.8, 16, 8, 3, 0],
  [9, 'PAS-003', '7790002000031', 'Queque de limón', 2, 2, 1, 'unidad', 'UND', 1.1, 2.2, 16, 6, 3, 0],
  [10, 'BEB-001', '7790003000016', 'Jugo de naranja 1.5 L', 3, 3, 1, 'unidad', 'UND', 1.6, 3.2, 16, 10, 4, 1],
  [11, 'BEB-002', '7790003000023', 'Agua mineral 500 ml', 3, 3, 1, 'unidad', 'UND', 0.3, 0.7, 16, 24, 8, 0],
  [12, 'BEB-003', '7790003000030', 'Refresco 2 L', 3, 3, 1, 'unidad', 'UND', 0.9, 1.8, 16, 3, 6, 0],
  [13, 'LAC-001', '7790004000015', 'Leche entera 1 L', 4, 4, 3, 'unidad', 'UND', 0.75, 1.4, 16, 5, 6, 1],
  [14, 'LAC-002', '7790004000022', 'Queso blanco 500 g', 4, 4, 3, 'unidad', 'UND', 2.1, 3.9, 16, 7, 4, 0],
];

let productos: Producto[] = productosBase.map(
  ([id, codigo, codigo_barras, descripcion, categoria_id, marca_id, proveedor_id, tipo_venta, unidad_medida,
    precio_costo_usd, precio_venta_usd, iva_pct, stock_actual, stock_minimo, acceso_rapido]) => {
    const cat = categorias.find((c) => c.id === categoria_id)!;
    const marca = marcas.find((m) => m.id === marca_id)!;
    const prov = proveedores.find((p) => p.id === proveedor_id)!;
    return {
      id, codigo, codigo_barras, descripcion, categoria_id, marca_id, proveedor_id,
      categoria_nombre: cat?.nombre ?? null,
      marca_nombre: marca?.nombre ?? null,
      proveedor_nombre: prov?.nombre ?? null,
      tipo_venta, unidad_medida, precio_costo_usd, precio_venta_usd, iva_pct,
      stock_actual, stock_minimo, controla_stock: cat?.controla_stock ?? 1,
      acceso_rapido, activo: 1,
    };
  }
);

type PlantillaVenta = {
  cajero: string;
  cliente: string;
  cedula: string;
  metodos: string;
  items: Array<[number, number]>;
  dias: number;
  hora: string;
  anulada?: boolean;
};

const plantillas: PlantillaVenta[] = [
  { cajero: 'Administrador', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'efectivo', items: [[1, 4], [7, 1]], dias: 0, hora: '08:15:22' },
  { cajero: 'Ana Pérez', cliente: 'María González', cedula: 'V-12345678', metodos: 'tarjeta', items: [[3, 2], [10, 1]], dias: 0, hora: '09:02:41' },
  { cajero: 'Carlos Ruiz', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'efectivo,tarjeta', items: [[5, 3], [8, 2]], dias: 0, hora: '10:18:05' },
  { cajero: 'Ana Pérez', cliente: 'José Hernández', cedula: 'V-23456789', metodos: 'pago_movil', items: [[9, 2], [11, 3]], dias: 0, hora: '11:40:33' },
  { cajero: 'Administrador', cliente: 'Carmen Díaz', cedula: 'V-34567890', metodos: 'transferencia', items: [[4, 6], [14, 1]], dias: 0, hora: '12:25:10' },
  { cajero: 'Carlos Ruiz', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'efectivo', items: [[2, 5], [6, 4]], dias: 1, hora: '08:44:19' },
  { cajero: 'Ana Pérez', cliente: 'Luis Rodríguez', cedula: 'V-45678901', metodos: 'tarjeta', items: [[7, 2], [12, 1]], dias: 1, hora: '10:11:52' },
  { cajero: 'Administrador', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'efectivo', items: [[1, 3], [5, 2], [10, 1]], dias: 2, hora: '09:30:07' },
  { cajero: 'Carlos Ruiz', cliente: 'Rosa Martínez', cedula: 'V-56789012', metodos: 'pago_movil', items: [[8, 3], [13, 2]], dias: 2, hora: '13:05:44' },
  { cajero: 'Ana Pérez', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'tarjeta', items: [[3, 4], [11, 2]], dias: 3, hora: '08:56:31' },
  { cajero: 'Administrador', cliente: 'Pedro Sánchez', cedula: 'V-67890123', metodos: 'transferencia', items: [[9, 1], [14, 2]], dias: 3, hora: '11:22:16' },
  { cajero: 'Carlos Ruiz', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'efectivo', items: [[4, 8], [6, 5]], dias: 4, hora: '09:12:58' },
  { cajero: 'Ana Pérez', cliente: 'Lucía Torres', cedula: 'V-78901234', metodos: 'efectivo,tarjeta', items: [[7, 2], [10, 2]], dias: 4, hora: '15:47:03' },
  { cajero: 'Administrador', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'tarjeta', items: [[2, 6], [12, 2]], dias: 5, hora: '10:34:27' },
  { cajero: 'Carlos Ruiz', cliente: 'Andrés Flores', cedula: 'V-89012345', metodos: 'pago_movil', items: [[5, 2], [8, 1], [13, 1]], dias: 6, hora: '12:08:49' },
  { cajero: 'Ana Pérez', cliente: 'Cliente Mostrador', cedula: 'V-00000000', metodos: 'efectivo', items: [[1, 2], [3, 1]], dias: 6, hora: '16:51:12', anulada: true },
];

function detalleDe(items: Array<[number, number]>): { detalle: any[]; total_usd: number } {
  let total = 0;
  const detalle = items.map(([productoId, cantidad], i) => {
    const p = productos.find((x) => x.id === productoId)!;
    const subtotal = r2(p.precio_venta_usd * cantidad);
    total += subtotal;
    return {
      id: 9000 + productoId * 10 + i,
      producto_id: p.id,
      codigo: p.codigo,
      descripcion: p.descripcion,
      cantidad,
      tipo_venta: p.tipo_venta,
      unidad_medida: p.unidad_medida,
      precio_unitario_usd: p.precio_venta_usd,
      iva_pct: p.iva_pct,
      descuento_pct: 0,
      total_usd: subtotal,
      total_ves: r2(subtotal * TASA),
    };
  });
  return { detalle, total_usd: r2(total) };
}

let proximoId = 5200;
let proximaFactura = 1300;
let ventas: Venta[] = plantillas.map((t, i) => {
  const { detalle, total_usd } = detalleDe(t.items);
  const fecha = fechaLocal(t.dias, t.hora);
  return {
    id: 5100 + i,
    factura_id: 1200 + i,
    numero: `F-2026-${String(1200 + i).padStart(5, '0')}`,
    fecha_local: fecha,
    fecha,
    cliente: t.cliente,
    cedula: t.cedula,
    cajero: t.cajero,
    usuario_id: t.cajero === 'Administrador' ? 1 : t.cajero === 'Ana Pérez' ? 2 : 3,
    metodos_pago: t.metodos,
    items: t.items.reduce((a, [, c]) => a + c, 0),
    total_usd,
    total_ves: r2(total_usd * TASA),
    tasa_cambio: TASA,
    estado: t.anulada ? 'anulada' : 'completada',
    motivo_anulacion: t.anulada ? 'Cobro duplicado (demo)' : null,
    detalle,
  };
});
let ultimaVenta: Venta = ventas[0];

let clientes = [
  { id: 1, cedula: 'V-12345678', nombre: 'María', apellido: 'González', telefono: '0424-1112233', activo: 1 },
  { id: 2, cedula: 'V-23456789', nombre: 'José', apellido: 'Hernández', telefono: '0412-4445566', activo: 1 },
  { id: 3, cedula: 'V-34567890', nombre: 'Carmen', apellido: 'Díaz', telefono: null, activo: 1 },
  { id: 4, cedula: 'V-00000000', nombre: 'Mostrador', apellido: 'Mostrador', telefono: null, activo: 1 },
];

type UsuarioDemo = {
  id: number;
  usuario: string;
  nombre: string;
  rol: string;
  activo: number;
  tiene_pin: number;
  ultimo_acceso: string | null;
};

let usuarios: UsuarioDemo[] = [
  { id: 1, usuario: 'admin', nombre: 'Administrador', rol: 'admin', activo: 1, tiene_pin: 1, ultimo_acceso: fechaLocal(0, '08:00:00') },
  { id: 2, usuario: 'ana', nombre: 'Ana Pérez', rol: 'cajero', activo: 1, tiene_pin: 1, ultimo_acceso: fechaLocal(0, '08:01:00') },
  { id: 3, usuario: 'carlos', nombre: 'Carlos Ruiz', rol: 'cajero', activo: 1, tiene_pin: 0, ultimo_acceso: fechaLocal(1, '08:03:00') },
];

let impresoras = [
  { id: 1, nombre: 'Ticket 58 mm (navegador)', tipo: 'navegador', direccion_ip: null, puerto: 9100, ancho: '58', copias: 1, activa: 1 },
  { id: 2, nombre: 'Termica red (ejemplo)', tipo: 'escpos', direccion_ip: '192.168.1.50', puerto: 9100, ancho: '80', copias: 1, activa: 0 },
];

let config: Record<string, string> = {
  NEGOCIO_NOMBRE: 'Panadería Pan Amado (demo)',
  NEGOCIO_RIF: 'J-00000000-0',
  NEGOCIO_DIRECCION: 'Av. Principal, Caracas',
  NEGOCIO_TELEFONO: '0212-000-0000',
  TICKET_PIE: '¡Gracias por su compra! Datos de ejemplo',
  TICKET_ANCHO: '58',
  TICKET_MOSTRAR_IVA: '1',
  PRECIOS_INCLUYEN_IVA: '1',
};

let estadoMoneda = {
  base: 'USD',
  cobro: 'VES',
  tasa: TASA,
  fecha: fechaLocal(0, '08:00:00'),
  variacion_pct: 0.42,
  simbolo_base: '$',
  simbolo_cobro: 'Bs.',
  precios_incluyen_iva: true,
  ticket_ancho: '58' as '58' | '80',
};

let tasas = [
  { id: 3, usd_ves: TASA, fecha: fechaLocal(0, '08:00:00'), nota: 'Tasa de referencia demo', activa: 1 },
  { id: 2, usd_ves: TASA - 0.35, fecha: fechaLocal(2, '09:00:00'), nota: 'Demo', activa: 0 },
  { id: 1, usd_ves: TASA - 0.8, fecha: fechaLocal(5, '09:00:00'), nota: 'Demo', activa: 0 },
];

let hotkeys = HOTKEYS_RESPALDO.map((h, i) => ({ ...h, id: i + 1, actualizado_en: fechaLocal(2, '10:00:00') }));

let movimientos = [
  { id: 1, producto_id: 7, codigo: 'PAS-001', descripcion: 'Torta de chocolate (porción)', tipo: 'entrada', cantidad: 20, costo_unitario_usd: 1.2, nota: 'Producción del día', fecha: fechaLocal(0, '07:30:00'), usuario_nombre: 'Administrador' },
  { id: 2, producto_id: 10, codigo: 'BEB-001', descripcion: 'Jugo de naranja 1.5 L', tipo: 'entrada', cantidad: 12, costo_unitario_usd: 1.6, nota: 'Pedido proveedor', fecha: fechaLocal(1, '15:20:00'), usuario_nombre: 'Ana Pérez' },
  { id: 3, producto_id: 13, codigo: 'LAC-001', descripcion: 'Leche entera 1 L', tipo: 'salida', cantidad: 4, costo_unitario_usd: 0.75, nota: 'Merma', fecha: fechaLocal(2, '11:10:00'), usuario_nombre: 'Carlos Ruiz' },
];

let caja: any = {
  id: 1,
  monto_inicial_usd: 80,
  fecha_apertura: fechaLocal(0, '08:00:00'),
  usuario_nombre: 'Administrador',
};

let cajaResumen: any = {
  ventas: 18,
  total_ventas_usd: 142.65,
  total_ventas_ves: r2(142.65 * TASA),
  esperado_efectivo_usd: 61.2,
  esperado_efectivo_ves: r2(61.2 * TASA),
  por_metodo: {
    efectivo: { usd: 61.2, ves: r2(61.2 * TASA) },
    tarjeta: { usd: 58.4, ves: r2(58.4 * TASA) },
    transferencia: { usd: 15.2, ves: r2(15.2 * TASA) },
    pago_movil: { usd: 7.85, ves: r2(7.85 * TASA) },
  },
};

let cajaHistorial = [
  { id: 1, fecha_apertura: fechaLocal(1, '08:00:00'), fecha_cierre: fechaLocal(1, '19:00:00'), usuario_nombre: 'Ana Pérez', monto_inicial_usd: 60, ventas: 22, esperado_efectivo_usd: 88.4, diferencia_usd: 0.1, estado: 'cerrada' },
  { id: 2, fecha_apertura: fechaLocal(2, '08:05:00'), fecha_cierre: fechaLocal(2, '18:55:00'), usuario_nombre: 'Carlos Ruiz', monto_inicial_usd: 75, ventas: 17, esperado_efectivo_usd: 71.25, diferencia_usd: -0.25, estado: 'cerrada' },
  { id: 3, fecha_apertura: fechaLocal(3, '08:10:00'), fecha_cierre: fechaLocal(3, '19:10:00'), usuario_nombre: 'Administrador', monto_inicial_usd: 50, ventas: 25, esperado_efectivo_usd: 96.7, diferencia_usd: 0, estado: 'cerrada' },
];

let respaldos = [
  { nombre: 'panaderia-demo-20261121-020000.db', tamano: 284160, creado_en: fechaLocal(0, '02:00:00') },
  { nombre: 'panaderia-demo-20261120-020000.db', tamano: 278528, creado_en: fechaLocal(1, '02:00:00') },
  { nombre: 'panaderia-demo-20261119-020000.db', tamano: 271360, creado_en: fechaLocal(2, '02:00:00') },
];

/* ------------------------------------------------------------------ */
/* Consultas                                                            */
/* ------------------------------------------------------------------ */

function filasInventario(incluirSinControl = false) {
  return productos
    .filter((p) => p.activo === 1 && (incluirSinControl || p.controla_stock === 1))
    .map((p) => ({
      producto_id: p.id,
      codigo: p.codigo,
      codigo_barras: p.codigo_barras,
      descripcion: p.descripcion,
      tipo_venta: p.tipo_venta,
      unidad_medida: p.unidad_medida,
      categoria: p.categoria_nombre,
      marca: p.marca_nombre,
      proveedor: p.proveedor_nombre,
      precio_costo_usd: p.precio_costo_usd,
      precio_venta_usd: p.precio_venta_usd,
      iva_pct: p.iva_pct,
      items_existentes: p.stock_actual,
      stock_minimo: p.stock_minimo,
      valor_costo_usd: r2(p.precio_costo_usd * p.stock_actual),
      valor_venta_usd: r2(p.precio_venta_usd * p.stock_actual),
      stock_bajo: p.stock_actual <= p.stock_minimo ? 1 : 0,
      controla_stock: p.controla_stock,
    }));
}

function filtrarVentas(params: any): Venta[] {
  const desde = String(params?.desde || '').replace(' ', 'T');
  const hasta = String(params?.hasta || '').replace(' ', 'T');
  const q = String(params?.q || '').toLowerCase().trim();
  return ventas
    .filter((v) => {
      if (desde && v.fecha_local.slice(0, 19) < desde.slice(0, 19)) return false;
      if (hasta && v.fecha_local.slice(0, 19) > hasta.slice(0, 19)) return false;
      if (!q) return true;
      const num = q.replace(/^#/, '');
      return (
        String(v.id).includes(num) ||
        String(v.factura_id).includes(num) ||
        v.numero.toLowerCase().includes(q) ||
        v.cliente.toLowerCase().includes(q) ||
        v.cedula.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => b.fecha_local.localeCompare(a.fecha_local));
}

function resumenDashboard() {
  const hoy = fechaLocal().slice(0, 10);
  const delDia = ventas.filter((v) => v.estado === 'completada' && v.fecha_local.startsWith(hoy));
  const total = delDia.reduce((a, v) => a + v.total_usd, 0);
  const top = new Map<string, { codigo: string; descripcion: string; unidades: number; total_usd: number }>();
  delDia.forEach((v) =>
    v.detalle.forEach((d: any) => {
      const actual = top.get(d.codigo) || { codigo: d.codigo, descripcion: d.descripcion, unidades: 0, total_usd: 0 };
      actual.unidades += d.cantidad;
      actual.total_usd += d.total_usd;
      top.set(d.codigo, actual);
    })
  );
  const pagos = new Map<string, { metodo: string; operaciones: number; total_usd: number }>();
  delDia.forEach((v) =>
    v.metodos_pago.split(',').filter(Boolean).forEach((m) => {
      const actual = pagos.get(m) || { metodo: m, operaciones: 0, total_usd: 0 };
      actual.operaciones += 1;
      actual.total_usd += v.total_usd;
      pagos.set(m, actual);
    })
  );
  return {
    dia: {
      total_usd: r2(total),
      ticket_promedio_usd: r2(delDia.length ? total / delDia.length : 0),
      utilidad_usd: r2(total * 0.34),
      margen_pct: 34,
    },
    total_alertas_stock: filasInventario().filter((f) => f.stock_bajo === 1).length,
    top_productos: [...top.values()].map((p) => ({ ...p, total_usd: r2(p.total_usd) })).sort((a, b) => b.total_usd - a.total_usd),
    formas_pago: [...pagos.values()].map((p) => ({ ...p, total_usd: r2(p.total_usd) })),
  };
}

function reporteVentas(params: any) {
  const lista = filtrarVentas(params).filter((v) => v.estado === 'completada');
  const total_usd = r2(lista.reduce((a, v) => a + v.total_usd, 0));
  const porDia = new Map<string, { dia: string; ventas: number; total_usd: number; total_ves: number }>();
  lista.forEach((v) => {
    const dia = v.fecha_local.slice(0, 10);
    const actual = porDia.get(dia) || { dia, ventas: 0, total_usd: 0, total_ves: 0 };
    actual.ventas += 1;
    actual.total_usd += v.total_usd;
    actual.total_ves += v.total_ves;
    porDia.set(dia, actual);
  });
  const porProducto = new Map<string, any>();
  lista.forEach((v) =>
    v.detalle.forEach((d: any) => {
      const actual = porProducto.get(d.codigo) || {
        codigo: d.codigo, descripcion: d.descripcion, unidades: 0, total_usd: 0, costo_usd: 0,
      };
      actual.unidades += d.cantidad;
      actual.total_usd += d.total_usd;
      const prod = productos.find((p) => p.id === d.producto_id);
      actual.costo_usd += (prod?.precio_costo_usd || 0) * d.cantidad;
      porProducto.set(d.codigo, actual);
    })
  );
  return {
    resumen: {
      ventas: lista.length,
      total_usd,
      total_ves: r2(lista.reduce((a, v) => a + v.total_ves, 0)),
      utilidad_usd: r2(total_usd * 0.34),
      margen_pct: 34,
      ticket_promedio_usd: r2(lista.length ? total_usd / lista.length : 0),
    },
    por_dia: [...porDia.values()].map((d) => ({ ...d, total_usd: r2(d.total_usd), total_ves: r2(d.total_ves) })).sort((a, b) => a.dia.localeCompare(b.dia)),
    por_producto: [...porProducto.values()].map((p) => ({ ...p, total_usd: r2(p.total_usd), costo_usd: r2(p.costo_usd) })).sort((a, b) => b.total_usd - a.total_usd),
  };
}

function reporteInventario() {
  const filas = filasInventario();
  return {
    totales: {
      productos: filas.length,
      valor_costo_usd: r2(filas.reduce((a, f) => a + f.valor_costo_usd, 0)),
      valor_venta_usd: r2(filas.reduce((a, f) => a + f.valor_venta_usd, 0)),
      stock_bajo: filas.filter((f) => f.stock_bajo === 1).length,
    },
    filas: filas.map((f) => ({
      codigo: f.codigo, descripcion: f.descripcion, marca: f.marca, proveedor: f.proveedor,
      precio_costo_usd: f.precio_costo_usd, precio_venta_usd: f.precio_venta_usd,
      iva_pct: f.iva_pct, stock_actual: f.items_existentes, valor_costo_usd: f.valor_costo_usd,
    })),
  };
}

/* ------------------------------------------------------------------ */
/* Adapter de axios                                                     */
/* ------------------------------------------------------------------ */

function rutaDe(config: any): string {
  return String(config?.url || '')
    .split('?')[0]
    .replace(/^\/?api\//, '')
    .replace(/^\//, '');
}

function cuerpoDe(data: any): any {
  if (!data) return {};
  if (typeof data === 'string') {
    try { return JSON.parse(data); } catch { return {}; }
  }
  return data;
}

function responder(config: any, data: any, status = 200) {
  return Promise.resolve({ data, status, statusText: status === 200 ? 'OK' : 'Creado', headers: {}, config });
}

function fallar(config: any, status: number, mensaje: string) {
  const err: any = new Error(mensaje);
  err.isAxiosError = true;
  err.config = config;
  err.response = { data: { error: { mensaje } }, status, statusText: 'Error', headers: {}, config };
  return Promise.reject(err);
}

function crearVenta(body: any) {
  const { detalle, total_usd } = detalleDe(
    (body.productos || []).map((it: any) => [Number(it.producto_id), Number(it.cantidad) || 0])
  );
  const metodos = (body.pagos || []).map((p: any) => p.metodo).filter(Boolean).join(',') || 'efectivo';
  const cliente = clientes.find((c) => c.id === Number(body.cliente_id)) || clientes[clientes.length - 1];
  const id = proximoId++;
  const factura_id = proximaFactura++;
  const fecha = fechaLocal(0, new Date().toTimeString().slice(0, 8) || '12:00:00');
  const venta: Venta = {
    id,
    factura_id,
    numero: `F-2026-${String(factura_id).padStart(5, '0')}`,
    fecha_local: fecha,
    fecha,
    cliente: `${cliente.nombre} ${cliente.apellido}`.trim() || 'Cliente Mostrador',
    cedula: cliente.cedula,
    cajero: USUARIO_DEMO.nombre,
    usuario_id: USUARIO_DEMO.id,
    metodos_pago: metodos,
    items: detalle.reduce((a: number, d: any) => a + d.cantidad, 0),
    total_usd,
    total_ves: r2(total_usd * estadoMoneda.tasa),
    tasa_cambio: estadoMoneda.tasa,
    estado: 'completada',
    detalle,
  };
  ventas.unshift(venta);
  ultimaVenta = venta;
  if (caja) {
    cajaResumen.ventas += 1;
    cajaResumen.total_ventas_usd = r2(cajaResumen.total_ventas_usd + total_usd);
    cajaResumen.total_ventas_ves = r2(cajaResumen.total_ventas_ves + venta.total_ves);
  }
  return venta;
}

function manejar(config: any) {
  const u = rutaDe(config);
  const m = String(config?.method || 'get').toLowerCase();
  const p = config?.params || {};
  const b = cuerpoDe(config?.data);
  const ok = (data: any) => responder(config, { data });
  const datos = (data: any) => ok(data);

  // Autenticacion
  if (u === 'auth/login' && m === 'post') return ok({ token: TOKEN_DEMO, usuario: USUARIO_DEMO });
  if (u === 'auth/me' && m === 'get') return ok({ usuario: USUARIO_DEMO });
  if (u === 'auth/pin' && m === 'post') return ok({ ok: true });
  if (u === 'auth/cambiar-password' && m === 'post') return ok({ ok: true });

  // Panel y reportes
  if (u === 'dashboard/resumen' && m === 'get') return datos(resumenDashboard());
  if (u === 'reportes/ventas' && m === 'get') return datos(reporteVentas(p));
  if (u === 'reportes/inventario' && m === 'get') return datos(reporteInventario());

  // Catalogos
  if (u === 'catalogos/categorias' && m === 'get') return datos(categorias);
  if (/^catalogos\/categorias\/\d+$/.test(u) && m === 'put') {
    const id = Number(u.split('/')[2]);
    const cat = categorias.find((c) => c.id === id);
    if (b.controla_stock !== undefined && cat) cat.controla_stock = Number(b.controla_stock);
    return datos(cat);
  }
  if (u === 'catalogos/marcas' && m === 'get') return datos(marcas);
  if (u === 'catalogos/marcas' && m === 'post') {
    const marca = { id: Math.max(...marcas.map((x) => x.id)) + 1, nombre: String(b.nombre || 'Nueva marca'), activo: 1 };
    marcas.push(marca);
    return datos(marca);
  }
  if (u === 'catalogos/proveedores' && m === 'get') return datos(proveedores);
  if (u === 'catalogos/proveedores' && m === 'post') {
    const prov = { ...proveedores[0], id: Math.max(...proveedores.map((x) => x.id)) + 1, nombre: String(b.nombre || 'Nuevo proveedor') };
    proveedores.push(prov);
    return datos(prov);
  }
  if (/^catalogos\/productos\/codigo-barras\/(.+)$/.test(u) && m === 'get') {
    const code = decodeURIComponent(u.split('/').slice(3).join('/'));
    const prod = productos.find((x) => x.codigo_barras === code || x.codigo === code);
    return prod ? datos(prod) : fallar(config, 404, 'Producto no encontrado en la demo');
  }
  if (/^catalogos\/productos\/\d+$/.test(u) && m === 'put') {
    const id = Number(u.split('/')[2]);
    const prod = productos.find((x) => x.id === id);
    if (!prod) return fallar(config, 404, 'Producto no encontrado');
    Object.assign(prod, {
      descripcion: b.descripcion ?? prod.descripcion,
      codigo: b.codigo ?? prod.codigo,
      codigo_barras: b.codigo_barras || null,
      precio_costo_usd: Number(b.precio_costo_usd) || prod.precio_costo_usd,
      precio_venta_usd: Number(b.precio_venta_usd) || prod.precio_venta_usd,
      stock_minimo: Number(b.stock_minimo) || 0,
      activo: b.activo ?? 1,
    });
    return datos(prod);
  }
  if (/^catalogos\/productos\/\d+$/.test(u) && m === 'delete') {
    const id = Number(u.split('/')[2]);
    productos = productos.filter((x) => x.id !== id);
    return ok({ ok: true });
  }
  if (u === 'catalogos/productos' && m === 'get') {
    let lista = p.activo === undefined ? productos : productos.filter((x) => x.activo === Number(p.activo));
    if (p.q) {
      const q = String(p.q).toLowerCase();
      lista = lista.filter((x) => x.codigo.toLowerCase().includes(q) || x.descripcion.toLowerCase().includes(q) || Boolean(x.codigo_barras?.includes(q)));
    }
    if (p.categoria_id) lista = lista.filter((x) => x.categoria_id === Number(p.categoria_id));
    if (p.acceso_rapido) lista = lista.filter((x) => x.acceso_rapido === 1);
    return datos(lista);
  }
  if (u === 'catalogos/productos' && m === 'post') {
    const cat = categorias.find((c) => c.id === Number(b.categoria_id));
    const prov = proveedores.find((x) => x.id === Number(b.proveedor_id));
    const prod: Producto = {
      id: Math.max(...productos.map((x) => x.id)) + 1,
      codigo: String(b.codigo || 'NUEVO'),
      codigo_barras: b.codigo_barras || null,
      descripcion: String(b.descripcion || 'Producto demo'),
      categoria_id: Number(b.categoria_id) || null,
      marca_id: Number(b.marca_id) || null,
      proveedor_id: Number(b.proveedor_id) || null,
      categoria_nombre: cat?.nombre ?? null,
      marca_nombre: marcas.find((x) => x.id === Number(b.marca_id))?.nombre ?? null,
      proveedor_nombre: prov?.nombre ?? null,
      tipo_venta: b.tipo_venta === 'peso' ? 'peso' : 'unidad',
      unidad_medida: String(b.unidad_medida || 'UND'),
      precio_costo_usd: Number(b.precio_costo_usd) || 0,
      precio_venta_usd: Number(b.precio_venta_usd) || 0,
      iva_pct: Number(b.iva_pct) || 16,
      stock_actual: Number(b.stock_actual) || 0,
      stock_minimo: Number(b.stock_minimo) || 0,
      controla_stock: cat?.controla_stock ?? 1,
      acceso_rapido: Number(b.acceso_rapido) || 0,
      activo: 1,
    };
    productos.push(prod);
    return datos(prod);
  }

  // Inventario
  if (u === 'inventario' && m === 'get') {
    let filas = filasInventario(Number(p.incluir_sin_control) === 1);
    if (p.q) {
      const q = String(p.q).toLowerCase();
      filas = filas.filter((f) =>
        [f.codigo, f.codigo_barras, f.descripcion, f.marca, f.proveedor].some((v) => String(v || '').toLowerCase().includes(q))
      );
    }
    if (Number(p.solo_stock_bajo) === 1) filas = filas.filter((f) => f.stock_bajo === 1);
    return datos(filas);
  }
  if (u === 'inventario/resumen' && m === 'get') {
    const filas = filasInventario();
    return datos({
      productos: filas.length,
      unidades: filas.reduce((a, f) => a + f.items_existentes, 0),
      valor_costo_usd: r2(filas.reduce((a, f) => a + f.valor_costo_usd, 0)),
      valor_venta_usd: r2(filas.reduce((a, f) => a + f.valor_venta_usd, 0)),
      margen_potencial_usd: r2(filas.reduce((a, f) => a + f.valor_venta_usd - f.valor_costo_usd, 0)),
    });
  }
  if (u === 'inventario/movimientos' && m === 'get') return datos(movimientos);
  if (u === 'inventario/movimientos' && m === 'post') {
    const prod = productos.find((x) => x.id === Number(b.producto_id));
    if (prod && prod.controla_stock === 1) {
      const cant = Number(b.cantidad) || 0;
      prod.stock_actual = Math.max(0, prod.stock_actual + (b.tipo === 'salida' ? -cant : cant));
    }
    const mov = {
      id: Math.max(...movimientos.map((x) => x.id)) + 1,
      producto_id: Number(b.producto_id),
      codigo: prod?.codigo || '',
      descripcion: prod?.descripcion || '',
      tipo: String(b.tipo || 'entrada'),
      cantidad: Number(b.cantidad) || 0,
      costo_unitario_usd: Number(b.costo_unitario_usd) || 0,
      nota: b.nota || null,
      fecha: fechaLocal(0, new Date().toTimeString().slice(0, 8) || '12:00:00'),
      usuario_nombre: USUARIO_DEMO.nombre,
    };
    movimientos.unshift(mov);
    return datos(mov);
  }

  // Ventas
  if (u === 'ventas' && m === 'get') return datos(filtrarVentas(p));
  if (u === 'ventas' && m === 'post') return datos({ venta: crearVenta(b) });
  if (/^ventas\/\d+\/anular$/.test(u) && m === 'post') {
    const id = Number(u.split('/')[1]);
    const venta = ventas.find((v) => v.id === id);
    if (!venta) return fallar(config, 404, 'Venta no encontrada');
    venta.estado = 'anulada';
    venta.motivo_anulacion = String(b.motivo || 'Anulada en demo');
    return datos({ venta });
  }
  if (/^ventas\/\d+$/.test(u) && m === 'get') {
    const id = Number(u.split('/')[1]);
    const venta = ventas.find((v) => v.id === id);
    return venta ? datos({ venta, detalle: venta.detalle }) : fallar(config, 404, 'Venta no encontrada');
  }
  if (u === 'ventas/impresoras/lista' && m === 'get') return datos(impresoras);
  if (/^ventas\/impresoras\/probar$/.test(u) && m === 'post') {
    return ok({ data: { mensaje: 'Demo: prueba simulada. No se envió nada a la impresora.' } });
  }
  if (u === 'ventas/impresoras' && m === 'post') {
    const imp = { ...impresoras[0], ...b, id: Math.max(...impresoras.map((x) => x.id)) + 1 };
    impresoras.push(imp);
    return datos(imp);
  }
  if (/^ventas\/impresoras\/\d+$/.test(u) && m === 'put') {
    const id = Number(u.split('/')[2]);
    const imp = impresoras.find((x) => x.id === id);
    if (imp) Object.assign(imp, b);
    return datos(imp);
  }
  if (/^ventas\/impresoras\/\d+$/.test(u) && m === 'delete') {
    const id = Number(u.split('/')[2]);
    impresoras = impresoras.filter((x) => x.id !== id);
    return ok({ ok: true });
  }

  // Clientes
  if (/^clientes\/cedula\/(.+)$/.test(u) && m === 'get') {
    const cedula = decodeURIComponent(u.split('/').slice(2).join('/'));
    const cliente = clientes.find((c) => c.cedula === cedula);
    return cliente ? datos(cliente) : fallar(config, 404, 'Cliente no encontrado');
  }
  if (u === 'clientes' && m === 'post') {
    const cliente = {
      id: Math.max(...clientes.map((c) => c.id)) + 1,
      cedula: String(b.cedula || ''),
      nombre: String(b.nombre || ''),
      apellido: String(b.apellido || ''),
      telefono: b.telefono || null,
      activo: 1,
    };
    clientes.push(cliente);
    return datos(cliente);
  }

  // Caja
  if (u === 'caja/estado' && m === 'get') {
    return datos({ abierta: Boolean(caja), caja, resumen: caja ? cajaResumen : null });
  }
  if (u === 'caja/historial' && m === 'get') return datos(cajaHistorial);
  if (u === 'caja/abrir' && m === 'post') {
    caja = {
      id: Math.max(...cajaHistorial.map((c) => c.id)) + 1,
      monto_inicial_usd: Number(b.monto_inicial_usd) || 0,
      fecha_apertura: fechaLocal(0, new Date().toTimeString().slice(0, 8) || '08:00:00'),
      usuario_nombre: USUARIO_DEMO.nombre,
    };
    cajaResumen = {
      ventas: 0, total_ventas_usd: 0, total_ventas_ves: 0,
      esperado_efectivo_usd: 0, esperado_efectivo_ves: 0, por_metodo: {},
    };
    return datos(caja);
  }
  if (/^caja\/\d+\/cerrar$/.test(u) && m === 'post') {
    const inicial = Number(caja?.monto_inicial_usd) || 0;
    const contado = Number(b.efectivo_contado_usd) || 0;
    cajaHistorial.unshift({
      id: caja?.id || 1,
      fecha_apertura: caja?.fecha_apertura || fechaLocal(0, '08:00:00'),
      fecha_cierre: fechaLocal(0, new Date().toTimeString().slice(0, 8) || '18:00:00'),
      usuario_nombre: USUARIO_DEMO.nombre,
      monto_inicial_usd: inicial,
      ventas: cajaResumen.ventas,
      esperado_efectivo_usd: cajaResumen.esperado_efectivo_usd,
      diferencia_usd: r2(contado - cajaResumen.esperado_efectivo_usd),
      estado: 'cerrada',
    });
    caja = null;
    return ok({ ok: true });
  }

  // Moneda
  if (u === 'moneda/estado' && m === 'get') return datos(estadoMoneda);
  if (u === 'moneda/config' && m === 'get') return datos(config);
  if (u === 'moneda/config' && m === 'put') {
    config[String(b.clave)] = String(b.valor ?? '');
    if (b.clave === 'TICKET_ANCHO') estadoMoneda.ticket_ancho = b.valor === '80' ? '80' : '58';
    if (b.clave === 'PRECIOS_INCLUYEN_IVA') estadoMoneda.precios_incluyen_iva = String(b.valor) === '1';
    return ok({ ok: true });
  }
  if (u === 'moneda/tasas' && m === 'get') return datos(tasas);
  if (u === 'moneda/tasas' && m === 'post') {
    const tasa = {
      id: Math.max(...tasas.map((t) => t.id)) + 1,
      usd_ves: Number(b.usd_ves) || TASA,
      fecha: fechaLocal(0, new Date().toTimeString().slice(0, 8) || '09:00:00'),
      nota: b.nota || null,
      activa: 1,
    };
    tasas.forEach((t) => (t.activa = 0));
    tasas.unshift(tasa);
    estadoMoneda.tasa = tasa.usd_ves;
    estadoMoneda.fecha = tasa.fecha;
    return datos(tasa);
  }

  // Atajos
  if (u === 'hotkeys' && m === 'get') return datos(hotkeys);
  if (u === 'hotkeys' && m === 'put') {
    (b.hotkeys || []).forEach((c: any) => {
      const h = hotkeys.find((x) => x.accion === c.accion);
      if (h) {
        h.tecla = String(c.tecla ?? h.tecla);
        h.activo = Number(c.activo ?? h.activo);
      }
    });
    return datos(hotkeys);
  }
  if (u === 'hotkeys/restablecer' && m === 'post') {
    hotkeys = HOTKEYS_RESPALDO.map((h, i) => ({ ...h, id: i + 1, actualizado_en: fechaLocal(0, '08:00:00') }));
    return datos(hotkeys);
  }

  // Usuarios
  if (u === 'usuarios' && m === 'get') return datos(usuarios);
  if (u === 'usuarios' && m === 'post') {
    const u3 = { id: Math.max(...usuarios.map((x) => x.id)) + 1, usuario: String(b.usuario || 'demo'), nombre: String(b.nombre || 'Demo'), rol: b.rol || 'cajero', activo: Number(b.activo ?? 1), tiene_pin: b.pin_anulacion ? 1 : 0, ultimo_acceso: null };
    usuarios.push(u3);
    return datos(u3);
  }
  if (/^usuarios\/\d+$/.test(u) && m === 'put') {
    const user = usuarios.find((x) => x.id === Number(u.split('/')[1]));
    if (user) Object.assign(user, { nombre: b.nombre ?? user.nombre, rol: b.rol ?? user.rol, activo: Number(b.activo ?? user.activo) });
    return datos(user);
  }
  if (/^usuarios\/\d+$/.test(u) && m === 'delete') {
    const user = usuarios.find((x) => x.id === Number(u.split('/')[1]));
    if (user) user.activo = 0;
    return ok({ ok: true });
  }

  // Respaldos
  if (u === 'respaldos' && m === 'get') {
    const ultimo = respaldos[0] || null;
    return datos({
      carpeta: 'C:\\respaldos (demo)', retencion: 7, automatico: true, hora: '02:00', dias: 7,
      proximo: fechaLocal(1, '02:00:00'), ultimo, horas_sin_respaldo: 6, respaldos,
    });
  }
  if (u === 'respaldos' && m === 'post') {
    const nombre = `panaderia-demo-${Date.now()}.db`;
    const resp = { nombre, tamano: 286720, creado_en: fechaLocal(0, new Date().toTimeString().slice(0, 8) || '12:00:00') };
    respaldos.unshift(resp);
    return ok({ data: resp });
  }
  if (/^respaldos\/(.+)$/.test(u) && m === 'get') {
    return responder(config, new Blob(['Respaldo de demostración. No contiene datos reales.\n'], { type: 'application/octet-stream' }));
  }

  console.warn('[demo] Ruta no simulada:', m.toUpperCase(), u);
  return fallar(config, 404, `Esta pantalla no está disponible en la demo (${u})`);
}

/* ------------------------------------------------------------------ */
/* Ticket y exportaciones                                               */
/* ------------------------------------------------------------------ */

function ticketHtml(venta: Venta, ancho: '58' | '80'): string {
  const filas = venta.detalle
    .map(
      (d: any) => `<tr>
        <td style="text-align:left">${esc(d.descripcion)}</td>
        <td style="text-align:center">${esc(d.cantidad)}</td>
        <td style="text-align:right">${Number(d.total_usd).toFixed(2)}</td>
      </tr>`
    )
    .join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
<title>Factura ${esc(venta.numero)} - Demo</title>
<style>
  @page { size: ${ancho}mm auto; margin: 2mm; }
  body { font-family: Consolas, monospace; font-size: ${ancho === '58' ? '11px' : '12px'}; width: ${ancho === '58' ? '220px' : '300px'}; margin: 0 auto; color: #111; }
  .logo { display:block; width: 88px; height: 88px; margin: 4px auto 6px; }
  h1 { text-align:center; font-size:14px; margin:4px 0; text-transform:uppercase; }
  .center { text-align:center; margin:2px 0; }
  hr { border:0; border-top:1px dashed #333; margin:6px 0; }
  table { width:100%; border-collapse:collapse; }
  th { text-align:left; border-bottom:1px solid #333; font-size:10px; }
  td { padding:2px 0; }
  .total { font-weight:bold; font-size:13px; }
  .pie { text-align:center; margin-top:8px; font-size:10px; }
  .aviso { text-align:center; font-size:9px; color:#666; margin-top:10px; }
</style></head><body>
<img class="logo" src="${LOGO_DATA_URI}" alt="Logo">
<h1>Panadería Pan Amado</h1>
<div class="center">RIF J-00000000-0</div>
<div class="center">Av. Principal, Caracas</div>
<hr>
<div>Factura: ${esc(venta.numero)}</div>
<div>Fecha: ${esc((venta.fecha_local || '').replace('T', ' '))}</div>
<hr>
<div>Cliente: ${esc(venta.cliente)}</div>
<div>Cédula: ${esc(venta.cedula)}</div>
<hr>
<div style="font-weight:bold;margin-bottom:4px">Productos</div>
<table><thead><tr><th>DESCRIPCIÓN</th><th>CANT.</th><th>USD</th></tr></thead><tbody>${filas}</tbody></table>
<hr>
<div class="total">TOTAL REF: ${venta.total_usd.toFixed(2)}</div>
<div class="total">TOTAL VES: ${venta.total_ves.toFixed(2)}</div>
<div class="center">Tasa: ${venta.tasa_cambio}</div>
<div class="pie">${esc(config.TICKET_PIE)}</div>
<div class="aviso">DEMO · DATOS DE EJEMPLO · NO ES UNA FACTURA REAL</div>
</body></html>`;
}

function instalarTicketDemo() {
  const original = window.open.bind(window);
  (window as any).open = (url?: any, target?: string, features?: string) => {
    const texto = String(url ?? '');
    if (texto.includes('/ticket')) {
      const id = Number(texto.match(/\/ventas\/(\d+)\/ticket/)?.[1] || 0);
      const venta = ventas.find((v) => v.id === id) || ultimaVenta;
      const ancho: '58' | '80' = texto.includes('ancho=80') ? '80' : '58';
      const blobUrl = URL.createObjectURL(new Blob([ticketHtml(venta, ancho)], { type: 'text/html' }));
      const w = original(blobUrl, target || '_blank', features);
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      return w;
    }
    return original(url, target, features);
  };
}

/** PDF minimo de una pagina, generado sin dependencias. */
function blobPdfDemo(titulo: string): Blob {
  const lineas = ['PANADERIA POS - DEMO', titulo, 'Datos de ejemplo. No corresponde a ventas reales.'];
  const stream = lineas
    .map((linea, i) => `BT /F1 14 Tf 50 ${760 - i * 26} Td (${linea.replace(/[()\\]/g, '')}) Tj ET`)
    .join('\n');
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objetos.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((o) => (pdf += `${String(o).padStart(10, '0')} 00000 n \n`));
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

const XLSX_DEMO_BASE64 = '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';

function blobXlsxDemo(): Blob {
  const bin = atob(XLSX_DEMO_BASE64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

function instalarFetchDemo() {
  const original = window.fetch.bind(window);
  window.fetch = async (input: any, init?: any) => {
    const url = String(typeof input === 'string' ? input : input?.url || '');
    if (!url.includes('/api/reportes/')) return original(input, init);
    const params = new URL(url, window.location.origin).searchParams;
    const formato = params.get('formato') || 'pdf';
    const blob = formato === 'xlsx' ? blobXlsxDemo() : blobPdfDemo('Reporte de demostracion');
    return new Response(blob, { status: 200, headers: { 'Content-Type': blob.type } });
  };
}

function agregarInsignia() {
  if (document.getElementById('badge-demo-pos')) return;
  const badge = document.createElement('div');
  badge.id = 'badge-demo-pos';
  badge.textContent = 'DEMO · datos de ejemplo';
  Object.assign(badge.style, {
    position: 'fixed', right: '10px', bottom: '10px', zIndex: '99999',
    background: 'rgba(17,24,39,0.9)', color: '#fff', padding: '6px 11px',
    borderRadius: '999px', font: '600 11px system-ui, sans-serif',
    boxShadow: '0 2px 10px rgba(0,0,0,0.25)', pointerEvents: 'none',
  } as CSSStyleDeclaration);
  document.body.appendChild(badge);
}

/** Se llama una sola vez, antes de renderizar React. */
export function instalarDemo() {
  localStorage.setItem('panaderia_token', TOKEN_DEMO);
  localStorage.setItem('panaderia_usuario', JSON.stringify(USUARIO_DEMO));
  (api.defaults as any).adapter = (config: any) => manejar(config);
  instalarFetchDemo();
  instalarTicketDemo();
  if (document.body) agregarInsignia();
  else document.addEventListener('DOMContentLoaded', agregarInsignia);
  console.info('[demo] Modo demostración activo: datos de ejemplo, sin backend real.');
}
