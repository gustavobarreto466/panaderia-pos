/** Tipos compartidos del dominio PANADERIA POS. */

export type Rol = 'admin' | 'cajero' | 'supervisor';
export type TipoVenta = 'unidad' | 'peso';
export type EstadoVenta = 'completada' | 'anulada';
export type MetodoPago = 'efectivo' | 'tarjeta' | 'transferencia' | 'pago_movil' | 'punto_venta' | 'credito';

export interface Usuario {
  id: number;
  usuario: string;
  nombre: string;
  rol: Rol;
  activo: number;
  ultimo_acceso: string | null;
  creado_en: string;
}

export interface Categoria {
  id: number;
  nombre: string;
  descripcion: string | null;
  color: string;
  icono: string;
  /** 1 = lleva inventario; 0 = se vende sin controlar stock (ej: Panes). */
  controla_stock: number;
  activo: number;
}

export interface Marca {
  id: number;
  nombre: string;
  activo: number;
}

export interface Proveedor {
  id: number;
  nombre: string;
  rif: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  dias_pago: number;
  activo: number;
}

export interface Producto {
  id: number;
  codigo: string;
  codigo_barras: string | null;
  descripcion: string;
  categoria_id: number | null;
  marca_id: number | null;
  proveedor_id: number | null;
  tipo_venta: TipoVenta;
  unidad_medida: string;
  precio_costo_usd: number;
  precio_venta_usd: number;
  iva_pct: number;
  stock_actual: number;
  stock_minimo: number;
  stock_maximo: number | null;
  version: number;
  /** 1 = controla inventario; 0 = se vende sin validar/descontar stock. */
  controla_stock: number;
  acceso_rapido: number;
  color: string | null;
  imagen: string | null;
  activo: number;
  creado_en: string;
  actualizado_en: string;
}

/** Fila de la vista v_inventario (lo que ve el usuario en Inventario). */
export interface FilaInventario {
  producto_id: number;
  codigo: string;
  codigo_barras: string | null;
  descripcion: string;
  tipo_venta: TipoVenta;
  unidad_medida: string;
  categoria: string | null;
  marca: string | null;
  proveedor: string | null;
  precio_costo_usd: number;
  precio_venta_usd: number;
  iva_pct: number;
  items_existentes: number;
  stock_minimo: number;
  stock_maximo: number | null;
  valor_costo_usd: number;
  valor_venta_usd: number;
  stock_bajo: number;
  /** 1 = controla inventario; 0 = categoria sin control (no alerta ni valoriza). */
  controla_stock: number;
  activo: number;
  actualizado_en: string;
}

export interface ProductoInput {
  codigo: string;
  codigo_barras?: string | null;
  descripcion: string;
  categoria_id?: number | null;
  marca_id?: number | null;
  proveedor_id?: number | null;
  tipo_venta?: TipoVenta;
  unidad_medida?: string;
  precio_costo_usd: number;
  precio_venta_usd: number;
  iva_pct?: number;
  stock_actual?: number;
  stock_minimo?: number;
  stock_maximo?: number | null;
  acceso_rapido?: number;
  color?: string | null;
  activo?: number;
}

export interface LineaVentaInput {
  producto_id: number;
  cantidad: number;
  descuento_pct?: number;
  precio_unitario_usd?: number;
}

export interface PagoInput {
  metodo: MetodoPago;
  monto_ves?: number;
  monto_usd?: number;
  recibido_ves?: number;
  recibido_usd?: number;
  referencia?: string | null;
}

export interface VentaInput {
  productos: LineaVentaInput[];
  pagos: PagoInput[];
  cliente_id?: number | null;
  cliente?: string;
  documento?: string | null;
  tasa_cambio?: number;
  observaciones?: string | null;
  idempotency_key?: string;
  caja_id?: number | null;
  terminal_id?: number | null;
}

export interface Venta {
  id: number;
  factura_id?: number;
  numero: string;
  caja_id: number | null;
  usuario_id: number;
  cliente_id: number | null;
  cliente: string;
  documento: string | null;
  fecha: string;
  /** Misma marca que `fecha`, ya convertida a la zona horaria del negocio. */
  fecha_local?: string;
  subtotal_usd: number;
  descuento_usd: number;
  impuesto_usd: number;
  total_usd: number;
  costo_total_usd: number;
  tasa_cambio: number;
  subtotal_ves: number;
  descuento_ves: number;
  impuesto_ves: number;
  total_ves: number;
  estado: EstadoVenta;
  anulada_por: number | null;
  anulada_en: string | null;
  motivo_anulacion: string | null;
  observaciones: string | null;
}

export interface DetalleVenta {
  id: number;
  venta_id: number;
  producto_id: number | null;
  codigo: string;
  descripcion: string;
  tipo_venta: TipoVenta;
  cantidad: number;
  precio_unitario_usd: number;
  precio_lista_usd: number;
  descuento_pct: number;
  descuento_usd: number;
  iva_pct: number;
  base_imponible_usd: number;
  impuesto_usd: number;
  total_usd: number;
  subtotal_ves: number;
  impuesto_ves: number;
  total_ves: number;
  costo_unitario_usd: number;
  total_costo_usd: number;
}

export interface Pago {
  id: number;
  venta_id: number;
  metodo: MetodoPago;
  monto_usd: number;
  monto_ves: number;
  recibido_usd: number;
  recibido_ves: number;
  vuelto_usd: number;
  vuelto_ves: number;
  referencia: string | null;
}

export interface TasaCambio {
  id: number;
  fecha: string;
  usd_ves: number;
  compra: number | null;
  venta: number | null;
  fuente: string;
  nota: string | null;
  creado_en: string;
}

export interface JwtPayload {
  sub: number;
  usuario: string;
  nombre: string;
  rol: Rol;
  terminal?: string | null;
}
