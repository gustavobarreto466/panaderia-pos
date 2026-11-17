import bcrypt from 'bcryptjs';
import { getDb } from './database';
import { env } from '../config/env';
import { hoyISO } from '../utils/fechas';
import { sembrarHotkeys } from '../modules/hotkeys/hotkeys.service';

/**
 * Datos iniciales del sistema (idempotente).
 * Se ejecuta en cada arranque: completa lo que falte sin duplicar nada.
 */

const CATEGORIAS = [
  { nombre: 'Panes', descripcion: 'Pan frances, pan integral, pan de azucar', color: '#e07a3f', icono: 'croissant', controla_stock: 0 },
  { nombre: 'Pasteles', descripcion: 'Pasteles y tortas', color: '#d2456b', icono: 'cake', controla_stock: 1 },
  { nombre: 'Bolleria', descripcion: 'Golfeados, cachitos, donas', color: '#c99a2e', icono: 'cookie', controla_stock: 1 },
  { nombre: 'Bebidas', descripcion: 'Refrescos, jugos, cafe', color: '#2f9e8f', icono: 'cup', controla_stock: 1 },
  { nombre: 'Insumos', descripcion: 'Harina, azucar, grasa, rellenos', color: '#6b7a8f', icono: 'box', controla_stock: 1 },
  { nombre: 'Servicios', descripcion: 'Recargas, delivery, otros', color: '#5c6bc0', icono: 'truck', controla_stock: 1 },
];

const MARCAS = ['La Estatutaria', 'Pre land', 'Nutripan', 'Generico', 'Local'];

const PROVEEDORES = [
  { nombre: 'Molinos del Centro', rif: 'J-40012345-6', telefono: '0412-1112233', dias_pago: 15 },
  { nombre: 'Distribuidora Lara', rif: 'J-30198765-4', telefono: '0414-5566778', dias_pago: 30 },
  { nombre: 'Lacteos La Casita', rif: 'J-30654321-0', telefono: '0424-3344556', dias_pago: 0 },
  { nombre: 'Insumos Panadero CA', rif: 'J-31222333-9', telefono: '0416-7788990', dias_pago: 7 },
];

const PRODUCTOS = [
  // codigo, desc, cat, tipo, unidad, costo, venta, iva, stock, minimo, rapido, marca, prov
  { codigo: 'PAN-001', descripcion: 'Pan Frances', categoria: 'Panes', tipo: 'peso', unidad: 'KG', costo: 0.55, venta: 1.2, iva: 16, stock: 120, minimo: 25, rapido: 1, marca: 'Local', proveedor: 'Molinos del Centro' },
  { codigo: 'PAN-002', descripcion: 'Panintegral', categoria: 'Panes', tipo: 'peso', unidad: 'KG', costo: 0.75, venta: 1.6, iva: 16, stock: 60, minimo: 15, rapido: 1, marca: 'Local', proveedor: 'Molinos del Centro' },
  { codigo: 'PAN-003', descripcion: 'Pan de Azucar (Marruecos)', categoria: 'Panes', tipo: 'peso', unidad: 'KG', costo: 0.6, venta: 1.35, iva: 16, stock: 40, minimo: 10, rapido: 0, marca: 'Local', proveedor: 'Molinos del Centro' },
  { codigo: 'PAN-004', descripcion: 'Pan Arabic', categoria: 'Panes', tipo: 'peso', unidad: 'KG', costo: 0.5, venta: 1.1, iva: 16, stock: 35, minimo: 10, rapido: 0, marca: 'Local', proveedor: 'Molinos del Centro' },
  { codigo: 'PAN-005', descripcion: 'Pan Petit', categoria: 'Panes', tipo: 'unidad', unidad: 'UND', costo: 0.12, venta: 0.3, iva: 16, stock: 200, minimo: 40, rapido: 0, marca: 'Local', proveedor: 'Molinos del Centro' },

  { codigo: 'PAS-001', descripcion: 'Pastel de Chocolate', categoria: 'Pasteles', tipo: 'unidad', unidad: 'UND', costo: 2.2, venta: 4.5, iva: 16, stock: 14, minimo: 4, rapido: 1, marca: 'Local', proveedor: 'Insumos Panadero CA' },
  { codigo: 'PAS-002', descripcion: 'Pastel de Vainilla', categoria: 'Pasteles', tipo: 'unidad', unidad: 'UND', costo: 2.1, venta: 4.3, iva: 16, stock: 12, minimo: 4, rapido: 0, marca: 'Local', proveedor: 'Insumos Panadero CA' },
  { codigo: 'PAS-003', descripcion: 'Torta de Fresas', categoria: 'Pasteles', tipo: 'unidad', unidad: 'UND', costo: 6.5, venta: 12.0, iva: 16, stock: 3, minimo: 2, rapido: 0, marca: 'Local', proveedor: 'Insumos Panadero CA' },
  { codigo: 'PAS-004', descripcion: 'Cupcake Sencillo', categoria: 'Pasteles', tipo: 'unidad', unidad: 'UND', costo: 0.35, venta: 0.9, iva: 16, stock: 48, minimo: 12, rapido: 1, marca: 'Nutripan', proveedor: 'Insumos Panadero CA' },

  { codigo: 'BOL-001', descripcion: 'Golfeado', categoria: 'Bolleria', tipo: 'unidad', unidad: 'UND', costo: 0.28, venta: 0.6, iva: 16, stock: 80, minimo: 20, rapido: 1, marca: 'Pre land', proveedor: 'Distribuidora Lara' },
  { codigo: 'BOL-002', descripcion: 'Cachito', categoria: 'Bolleria', tipo: 'unidad', unidad: 'UND', costo: 0.25, venta: 0.55, iva: 16, stock: 75, minimo: 20, rapido: 1, marca: 'Pre land', proveedor: 'Distribuidora Lara' },
  { codigo: 'BOL-003', descripcion: 'Dona Azucarada', categoria: 'Bolleria', tipo: 'unidad', unidad: 'UND', costo: 0.2, venta: 0.45, iva: 16, stock: 60, minimo: 15, rapido: 0, marca: 'Pre land', proveedor: 'Distribuidora Lara' },
  { codigo: 'BOL-004', descripcion: 'Empanada de Carne', categoria: 'Bolleria', tipo: 'unidad', unidad: 'UND', costo: 0.45, venta: 0.95, iva: 16, stock: 45, minimo: 12, rapido: 0, marca: 'Local', proveedor: 'Distribuidora Lara' },
  { codigo: 'BOL-005', descripcion: 'Empanada de Cheese', categoria: 'Bolleria', tipo: 'unidad', unidad: 'UND', costo: 0.45, venta: 0.95, iva: 16, stock: 40, minimo: 12, rapido: 0, marca: 'Local', proveedor: 'Distribuidora Lara' },

  { codigo: 'BEB-001', descripcion: 'Refresco 500ml (Lata)', categoria: 'Bebidas', tipo: 'unidad', unidad: 'UND', costo: 0.55, venta: 1.1, iva: 16, stock: 96, minimo: 24, rapido: 1, marca: 'Generico', proveedor: 'Distribuidora Lara' },
  { codigo: 'BEB-002', descripcion: 'Refresco 1.5L', categoria: 'Bebidas', tipo: 'unidad', unidad: 'UND', costo: 1.2, venta: 2.2, iva: 16, stock: 30, minimo: 8, rapido: 0, marca: 'Generico', proveedor: 'Distribuidora Lara' },
  { codigo: 'BEB-003', descripcion: 'Agua Mineral 500ml', categoria: 'Bebidas', tipo: 'unidad', unidad: 'UND', costo: 0.12, venta: 0.35, iva: 16, stock: 120, minimo: 30, rapido: 0, marca: 'Generico', proveedor: 'Distribuidora Lara' },
  { codigo: 'BEB-004', descripcion: 'Cafe Espresso', categoria: 'Bebidas', tipo: 'unidad', unidad: 'UND', costo: 0.18, venta: 0.45, iva: 16, stock: 200, minimo: 40, rapido: 1, marca: 'La Estatutaria', proveedor: 'Lacteos La Casita' },

  { codigo: 'INS-001', descripcion: 'Harina de Trigo (kg)', categoria: 'Insumos', tipo: 'peso', unidad: 'KG', costo: 0.68, venta: 0, iva: 16, stock: 250, minimo: 50, rapido: 0, marca: 'Generico', proveedor: 'Molinos del Centro' },
  { codigo: 'INS-002', descripcion: 'Azucar (kg)', categoria: 'Insumos', tipo: 'peso', unidad: 'KG', costo: 0.75, venta: 0, iva: 16, stock: 90, minimo: 20, rapido: 0, marca: 'Generico', proveedor: 'Molinos del Centro' },
  { codigo: 'INS-003', descripcion: 'Grasa (kg)', categoria: 'Insumos', tipo: 'peso', unidad: 'KG', costo: 1.6, venta: 0, iva: 16, stock: 40, minimo: 10, rapido: 0, marca: 'Generico', proveedor: 'Insumos Panadero CA' },
  { codigo: 'INS-004', descripcion: 'Leche en Polvo (kg)', categoria: 'Insumos', tipo: 'peso', unidad: 'KG', costo: 4.2, venta: 0, iva: 16, stock: 18, minimo: 5, rapido: 0, marca: 'Nutripan', proveedor: 'Lacteos La Casita' },
  { codigo: 'INS-005', descripcion: 'Relleno de Chocolate (kg)', categoria: 'Insumos', tipo: 'peso', unidad: 'KG', costo: 3.4, venta: 0, iva: 16, stock: 8, minimo: 3, rapido: 0, marca: 'Nutripan', proveedor: 'Insumos Panadero CA' },
];

const CONFIG = [
  { clave: 'NEGOCIO_NOMBRE', valor: 'Panaderia Doña Rosa', descripcion: 'Nombre comercial que aparece en los tickets' },
  { clave: 'NEGOCIO_RIF', valor: 'J-40123456-7', descripcion: 'RIF del negocio' },
  { clave: 'NEGOCIO_DIRECCION', valor: 'Av. Principal, local 12', descripcion: 'Direccion en el ticket' },
  { clave: 'NEGOCIO_TELEFONO', valor: '0412-1234567', descripcion: 'Telefono en el ticket' },
  { clave: 'TICKET_ANCHO', valor: '58', descripcion: 'Ancho de la impresora: 58 o 80' },
  { clave: 'TICKET_MOSTRAR_IVA', valor: '1', descripcion: 'Mostrar el desglose de IVA en el ticket' },
  { clave: 'TICKET_PIE', valor: '¡Gracias por su compra! Vuelva pronto', descripcion: 'Mensaje al pie del ticket' },
  { clave: 'PRECIOS_INCLUYEN_IVA', valor: '1', descripcion: '1 = los precios de catalogo ya incluyen el IVA' },
  { clave: 'IVA_POR_DEFECTO', valor: '16', descripcion: 'Alicuota de IVA por defecto (%)' },
  { clave: 'MONEDA_BASE', valor: 'USD', descripcion: 'Moneda de referencia de los precios' },
  { clave: 'MONEDA_COBRO', valor: 'VES', descripcion: 'Moneda de cobro en el mostrador' },
  { clave: 'STOCK_NEGATIVO_PERMITIDO', valor: '0', descripcion: '1 = permitir vender por debajo del stock' },
];

/** Completa la base con los datos iniciales. Idempotente. */
export function ensureConfiguracion(): void {
  const db = getDb();
  sembrarHotkeys();

  // --- Configuracion ---
  const stmtConfig = db.prepare(
    `INSERT INTO configuracion (clave, valor, tipo, descripcion)
     VALUES (?, ?, 'texto', ?) ON CONFLICT(clave) DO NOTHING`
  );
  for (const c of CONFIG) stmtConfig.run(c.clave, c.valor, c.descripcion);

  // --- Tasa de cambio inicial ---
  const hayTasa = db.prepare('SELECT COUNT(*) AS n FROM tasas_cambio').get() as { n: number };
  if (!hayTasa.n) {
    db.prepare(
      `INSERT INTO tasas_cambio (fecha, usd_ves, fuente, nota)
       VALUES (?, ?, 'sistema', 'Tasa inicial del sistema')`
    ).run(hoyISO(), env.tasaCambioInicial);
  }

  // --- Usuarios ---
  const hayUsuarios = db.prepare('SELECT COUNT(*) AS n FROM usuarios').get() as { n: number };
  if (!hayUsuarios.n) {
    const stmt = db.prepare(
      `INSERT INTO usuarios (usuario, nombre, password_hash, rol, pin_anulacion)
       VALUES (?, ?, ?, ?, ?)`
    );
    stmt.run('admin', 'Administrador', bcrypt.hashSync('admin123', 10), 'admin', bcrypt.hashSync('1234', 10));
    stmt.run('caja1', 'Caja 1', bcrypt.hashSync('caja123', 10), 'cajero', null);
    stmt.run('caja2', 'Caja 2', bcrypt.hashSync('caja123', 10), 'cajero', null);
    console.log('[SEED] Usuarios creados: admin/admin123 | caja1/caja123 | caja2/caja123 (PIN anulacion: 1234)');
  }

  // --- Categorias ---
  const hayCategorias = db.prepare('SELECT COUNT(*) AS n FROM categorias').get() as { n: number };
  if (!hayCategorias.n) {
    const stmt = db.prepare(
      'INSERT INTO categorias (nombre, descripcion, color, icono, controla_stock) VALUES (?, ?, ?, ?, ?)'
    );
    for (const c of CATEGORIAS) stmt.run(c.nombre, c.descripcion, c.color, c.icono, c.controla_stock);
  }

  // --- Marcas ---
  const hayMarcas = db.prepare('SELECT COUNT(*) AS n FROM marcas').get() as { n: number };
  if (!hayMarcas.n) {
    const stmt = db.prepare('INSERT INTO marcas (nombre) VALUES (?)');
    for (const m of MARCAS) stmt.run(m);
  }

  // --- Proveedores ---
  const hayProveedores = db.prepare('SELECT COUNT(*) AS n FROM proveedores').get() as { n: number };
  if (!hayProveedores.n) {
    const stmt = db.prepare(
      'INSERT INTO proveedores (nombre, rif, telefono, dias_pago) VALUES (?, ?, ?, ?)'
    );
    for (const p of PROVEEDORES) stmt.run(p.nombre, p.rif, p.telefono, p.dias_pago);
  }

  // --- Productos ---
  const hayProductos = db.prepare('SELECT COUNT(*) AS n FROM productos').get() as { n: number };
  if (!hayProductos.n) {
    const idCat = (nombre: string) =>
      (db.prepare('SELECT id FROM categorias WHERE nombre = ?').get(nombre) as any)?.id ?? null;
    const idMarca = (nombre: string) =>
      (db.prepare('SELECT id FROM marcas WHERE nombre = ?').get(nombre) as any)?.id ?? null;
    const idProv = (nombre: string) =>
      (db.prepare('SELECT id FROM proveedores WHERE nombre = ?').get(nombre) as any)?.id ?? null;

    const stmt = db.prepare(
      `INSERT INTO productos (
         codigo, descripcion, categoria_id, marca_id, proveedor_id, tipo_venta, unidad_medida,
         precio_costo_usd, precio_venta_usd, iva_pct, stock_actual, stock_minimo, acceso_rapido
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of PRODUCTOS) {
      stmt.run(
        p.codigo, p.descripcion, idCat(p.categoria), idMarca(p.marca), idProv(p.proveedor),
        p.tipo, p.unidad, p.costo, p.venta, p.iva, p.stock, p.minimo, p.rapido
      );
      const id = (db.prepare('SELECT id FROM productos WHERE codigo = ?').get(p.codigo) as any).id;
      db.prepare(
        `INSERT INTO movimientos_inventario
           (producto_id, tipo, cantidad, stock_resultante, costo_unitario_usd, precio_venta_usd,
            proveedor_id, referencia, nota)
         VALUES (?, 'entrada', ?, ?, ?, ?, ?, 'INICIAL', 'Carga inicial del sistema')`
      ).run(id, p.stock, p.stock, p.costo, p.venta, idProv(p.proveedor));
    }
    console.log(`[SEED] ${PRODUCTOS.length} productos de panaderia cargados`);
  }
}
