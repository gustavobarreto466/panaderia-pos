import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { getDb } from '../../db/database';
import { r2, r3 } from '../../utils/decimal';
import { fechaLegible, hoyISO } from '../../utils/fechas';

/**
 * REPORTES: ventas, inventario y cierre de caja.
 * Exportables a PDF (pdfkit) y Excel (exceljs), ademas de JSON para la UI.
 */

const ETIQUETAS_PAGO: Record<string, string> = {
  efectivo: 'Efectivo',
  tarjeta: 'Tarjeta',
  transferencia: 'Transferencia',
  pago_movil: 'Pago movil',
  punto_venta: 'Punto de venta',
  credito: 'Credito',
};

export interface RangoReporte {
  desde: string;
  hasta: string;
}

/* ------------------------------------------------------------------ */
/* REPORTE DE VENTAS                                                   */
/* ------------------------------------------------------------------ */

export function reporteVentas(rango: RangoReporte) {
  const db = getDb();
  const desde = `${rango.desde} 00:00:00`;
  const hasta = `${rango.hasta} 23:59:59`;

  const resumen = db
    .prepare(
      `SELECT COUNT(*) AS ventas,
              COALESCE(SUM(subtotal_usd),0) AS subtotal_usd,
              COALESCE(SUM(descuento_usd),0) AS descuento_usd,
              COALESCE(SUM(impuesto_usd),0) AS impuesto_usd,
              COALESCE(SUM(total_usd),0) AS total_usd,
              COALESCE(SUM(total_ves),0) AS total_ves,
              COALESCE(SUM(costo_total_usd),0) AS costo_usd
       FROM ventas
       WHERE estado='completada' AND fecha BETWEEN @desde AND @hasta`
    )
    .get({ desde, hasta }) as any;

  const anuladas = db
    .prepare(
      `SELECT COUNT(*) AS n, COALESCE(SUM(total_usd),0) AS total_usd
       FROM ventas WHERE estado='anulada' AND fecha BETWEEN @desde AND @hasta`
    )
    .get({ desde, hasta }) as any;

  const porDia = db
    .prepare(
      `SELECT substr(fecha,1,10) AS dia, COUNT(*) AS ventas,
              COALESCE(SUM(total_usd),0) AS total_usd,
              COALESCE(SUM(total_ves),0) AS total_ves,
              COALESCE(SUM(impuesto_usd),0) AS impuesto_usd
       FROM ventas WHERE estado='completada' AND fecha BETWEEN @desde AND @hasta
       GROUP BY dia ORDER BY dia`
    )
    .all({ desde, hasta }) as any[];

  const porProducto = db
    .prepare(
      `SELECT d.codigo, d.descripcion, c.nombre AS categoria,
              COALESCE(SUM(d.cantidad),0) AS unidades,
              COALESCE(SUM(d.total_usd),0) AS total_usd,
              COALESCE(SUM(d.total_costo_usd),0) AS costo_usd,
              COALESCE(SUM(d.impuesto_usd),0) AS impuesto_usd
       FROM detalle_ventas d
       JOIN ventas v ON v.id = d.venta_id
       LEFT JOIN productos p ON p.id = d.producto_id
       LEFT JOIN categorias c ON c.id = p.categoria_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta
       GROUP BY d.codigo, d.descripcion, c.nombre
       ORDER BY total_usd DESC`
    )
    .all({ desde, hasta }) as any[];

  const porCajero = db
    .prepare(
      `SELECT u.nombre AS cajero, COUNT(*) AS ventas,
              COALESCE(SUM(v.total_usd),0) AS total_usd
       FROM ventas v JOIN usuarios u ON u.id = v.usuario_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta
       GROUP BY u.nombre ORDER BY total_usd DESC`
    )
    .all({ desde, hasta }) as any[];

  const porFormaPago = db
    .prepare(
      `SELECT p.metodo, COUNT(DISTINCT p.venta_id) AS operaciones,
              COALESCE(SUM(p.monto_usd),0) AS total_usd,
              COALESCE(SUM(p.monto_ves),0) AS total_ves
       FROM pagos_venta p JOIN ventas v ON v.id = p.venta_id
       WHERE v.estado='completada' AND v.fecha BETWEEN @desde AND @hasta
       GROUP BY p.metodo ORDER BY total_usd DESC`
    )
    .all({ desde, hasta }) as any[];

  const ventas = db
    .prepare(
      `SELECT v.numero, v.fecha, v.cliente, v.documento, v.estado,
              v.subtotal_usd, v.descuento_usd, v.impuesto_usd, v.total_usd, v.total_ves,
              v.tasa_cambio, u.nombre AS cajero,
              (SELECT GROUP_CONCAT(p.metodo) FROM pagos_venta p WHERE p.venta_id=v.id) AS metodos
       FROM ventas v LEFT JOIN usuarios u ON u.id = v.usuario_id
       WHERE v.fecha BETWEEN @desde AND @hasta
       ORDER BY v.id DESC`
    )
    .all({ desde, hasta }) as any[];

  const totalUsd = r2(resumen.total_usd);

  return {
    rango,
    generado_en: new Date().toISOString(),
    resumen: {
      ...resumen,
      total_usd: totalUsd,
      utilidad_usd: r2(totalUsd - resumen.costo_usd),
      margen_pct: totalUsd > 0 ? r2(((totalUsd - resumen.costo_usd) / totalUsd) * 100) : 0,
      ticket_promedio_usd: resumen.ventas > 0 ? r2(totalUsd / resumen.ventas) : 0,
      anuladas: anuladas.n,
      monto_anulado_usd: r2(anuladas.total_usd),
    },
    por_dia: porDia,
    por_producto: porProducto,
    por_cajero: porCajero,
    por_forma_pago: porFormaPago,
    ventas,
  };
}

/* ------------------------------------------------------------------ */
/* REPORTE DE INVENTARIO                                               */
/* ------------------------------------------------------------------ */

export function reporteInventario(filtros: { soloActivos?: boolean } = {}) {
  const db = getDb();
  const filas = db
    .prepare(
      `SELECT p.codigo, p.descripcion, c.nombre AS categoria, m.nombre AS marca,
              pr.nombre AS proveedor,
              p.tipo_venta, p.unidad_medida,
              p.precio_costo_usd, p.precio_venta_usd, p.iva_pct,
              p.stock_actual, p.stock_minimo,
              (p.stock_actual * p.precio_costo_usd) AS valor_costo_usd,
              (p.stock_actual * p.precio_venta_usd) AS valor_venta_usd,
              COALESCE(c.controla_stock, 1) AS controla_stock,
              p.activo
       FROM productos p
       LEFT JOIN categorias  c  ON p.categoria_id = c.id
       LEFT JOIN marcas      m  ON p.marca_id     = m.id
       LEFT JOIN proveedores pr ON p.proveedor_id = pr.id
       ${filtros.soloActivos === false ? '' : 'WHERE p.activo = 1'}
       ORDER BY c.nombre, p.descripcion`
    )
    .all() as any[];

  // Solo las categorias que controlan inventario suman existencias y valor.
  const controladas = filas.filter((f) => f.controla_stock !== 0);
  const totales = controladas.reduce(
    (acc, f) => ({
      costo: acc.costo + (f.valor_costo_usd || 0),
      venta: acc.venta + (f.valor_venta_usd || 0),
      stock: acc.stock + (f.stock_actual || 0),
    }),
    { costo: 0, venta: 0, stock: 0 }
  );

  return {
    generado_en: new Date().toISOString(),
    filas: filas.map((f) => ({
      ...f,
      stock_actual: r3(f.stock_actual),
      valor_costo_usd: r2(f.valor_costo_usd),
      valor_venta_usd: r2(f.valor_venta_usd),
    })),
    totales: {
      productos: controladas.length,
      unidades: r3(totales.stock),
      valor_costo_usd: r2(totales.costo),
      valor_venta_usd: r2(totales.venta),
      utilidad_potencial_usd: r2(totales.venta - totales.costo),
      stock_bajo: controladas.filter((f) => f.stock_actual <= f.stock_minimo).length,
    },
  };
}

/* ------------------------------------------------------------------ */
/* EXPORTACION A EXCEL                                                 */
/* ------------------------------------------------------------------ */

export async function ventasExcel(rango: RangoReporte): Promise<Buffer> {
  const datos = reporteVentas(rango);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Panaderia POS';
  wb.created = new Date();

  // --- Hoja 1: Resumen ---
  const s1 = wb.addWorksheet('Resumen');
  s1.columns = [
    { header: 'Concepto', key: 'concepto', width: 34 },
    { header: 'Valor', key: 'valor', width: 22 },
  ];
  s1.getRow(1).font = { bold: true, size: 13 };
  s1.addRow({ concepto: 'REPORTE DE VENTAS', valor: '' });
  s1.addRow({ concepto: 'Periodo desde', valor: rango.desde });
  s1.addRow({ concepto: 'Periodo hasta', valor: rango.hasta });
  s1.addRow({ concepto: 'Generado', valor: fechaLegible(new Date().toISOString()) });
  s1.addRow({});
  s1.addRow({ concepto: 'Cantidad de ventas', valor: datos.resumen.ventas });
  s1.addRow({ concepto: 'Total USD', valor: datos.resumen.total_usd });
  s1.addRow({ concepto: 'Total VES', valor: datos.resumen.total_ves });
  s1.addRow({ concepto: 'Subtotal USD', valor: datos.resumen.subtotal_usd });
  s1.addRow({ concepto: 'Descuentos USD', valor: datos.resumen.descuento_usd });
  s1.addRow({ concepto: 'Impuestos USD', valor: datos.resumen.impuesto_usd });
  s1.addRow({ concepto: 'Costo USD', valor: datos.resumen.costo_usd });
  s1.addRow({ concepto: 'Utilidad USD', valor: datos.resumen.utilidad_usd });
  s1.addRow({ concepto: 'Margen %', valor: datos.resumen.margen_pct });
  s1.addRow({ concepto: 'Ticket promedio USD', valor: datos.resumen.ticket_promedio_usd });
  s1.addRow({ concepto: 'Ventas anuladas', valor: datos.resumen.anuladas });

  // --- Hoja 2: Ventas ---
  const s2 = wb.addWorksheet('Ventas');
  s2.columns = [
    { header: 'Numero', key: 'numero', width: 16 },
    { header: 'Fecha', key: 'fecha', width: 20 },
    { header: 'Cajero', key: 'cajero', width: 18 },
    { header: 'Cliente', key: 'cliente', width: 22 },
    { header: 'Documento', key: 'documento', width: 14 },
    { header: 'Pago', key: 'metodos', width: 16 },
    { header: 'Subtotal USD', key: 'subtotal_usd', width: 14 },
    { header: 'Desc USD', key: 'descuento_usd', width: 12 },
    { header: 'IVA USD', key: 'impuesto_usd', width: 12 },
    { header: 'Total USD', key: 'total_usd', width: 13 },
    { header: 'Total VES', key: 'total_ves', width: 14 },
    { header: 'Tasa', key: 'tasa_cambio', width: 10 },
    { header: 'Estado', key: 'estado', width: 12 },
  ];
  s2.getRow(1).font = { bold: true };
  s2.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF2F6FF' } };
  for (const v of datos.ventas) {
    s2.addRow({
      numero: v.numero,
      fecha: fechaLegible(v.fecha),
      cajero: v.cajero,
      cliente: v.cliente,
      documento: v.documento ?? '',
      metodos: (v.metodos || '').split(',').map((m: string) => ETIQUETAS_PAGO[m] ?? m).join(' + '),
      subtotal_usd: r2(v.subtotal_usd),
      descuento_usd: r2(v.descuento_usd),
      impuesto_usd: r2(v.impuesto_usd),
      total_usd: r2(v.total_usd),
      total_ves: r2(v.total_ves),
      tasa_cambio: v.tasa_cambio,
      estado: v.estado,
    });
  }
  s2.autoFilter = { from: 'A1', to: 'M1' };

  // --- Hoja 3: Productos ---
  const s3 = wb.addWorksheet('Productos');
  s3.columns = [
    { header: 'Codigo', key: 'codigo', width: 14 },
    { header: 'Descripcion', key: 'descripcion', width: 30 },
    { header: 'Categoria', key: 'categoria', width: 18 },
    { header: 'Unidades', key: 'unidades', width: 12 },
    { header: 'Total USD', key: 'total_usd', width: 13 },
    { header: 'Costo USD', key: 'costo_usd', width: 13 },
    { header: 'Utilidad USD', key: 'utilidad', width: 14 },
    { header: 'IVA USD', key: 'impuesto_usd', width: 12 },
  ];
  s3.getRow(1).font = { bold: true };
  for (const p of datos.por_producto) {
    s3.addRow({
      codigo: p.codigo,
      descripcion: p.descripcion,
      categoria: p.categoria ?? '',
      unidades: r2(p.unidades),
      total_usd: r2(p.total_usd),
      costo_usd: r2(p.costo_usd),
      utilidad: r2(p.total_usd - p.costo_usd),
      impuesto_usd: r2(p.impuesto_usd),
    });
  }

  // --- Hoja 4: Por cajero / forma de pago ---
  const s4 = wb.addWorksheet('Cajeros y Pagos');
  s4.columns = [
    { header: 'Tipo', key: 'tipo', width: 16 },
    { header: 'Nombre', key: 'nombre', width: 24 },
    { header: 'Operaciones', key: 'ops', width: 14 },
    { header: 'Total USD', key: 'total_usd', width: 14 },
    { header: 'Total VES', key: 'total_ves', width: 14 },
  ];
  s4.getRow(1).font = { bold: true };
  for (const c of datos.por_cajero) {
    s4.addRow({ tipo: 'Cajero', nombre: c.cajero, ops: c.ventas, total_usd: r2(c.total_usd), total_ves: '' });
  }
  for (const p of datos.por_forma_pago) {
    s4.addRow({
      tipo: 'Forma de pago',
      nombre: ETIQUETAS_PAGO[p.metodo] ?? p.metodo,
      ops: p.operaciones,
      total_usd: r2(p.total_usd),
      total_ves: r2(p.total_ves),
    });
  }

  return (await wb.xlsx.writeBuffer()) as unknown as Buffer;
}

export async function inventarioExcel(): Promise<Buffer> {
  const datos = reporteInventario();
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Panaderia POS';

  const s = wb.addWorksheet('Inventario');
  s.columns = [
    { header: 'Codigo', key: 'codigo', width: 14 },
    { header: 'Descripcion', key: 'descripcion', width: 30 },
    { header: 'Categoria', key: 'categoria', width: 18 },
    { header: 'Marca', key: 'marca', width: 16 },
    { header: 'Proveedor', key: 'proveedor', width: 22 },
    { header: 'Tipo', key: 'tipo_venta', width: 10 },
    { header: 'Costo USD', key: 'precio_costo_usd', width: 12 },
    { header: 'Venta USD', key: 'precio_venta_usd', width: 12 },
    { header: '% IVA', key: 'iva_pct', width: 9 },
    { header: 'Stock', key: 'stock_actual', width: 11 },
    { header: 'Minimo', key: 'stock_minimo', width: 10 },
    { header: 'Valor Costo USD', key: 'valor_costo_usd', width: 16 },
    { header: 'Valor Venta USD', key: 'valor_venta_usd', width: 16 },
    { header: 'Estado', key: 'estado', width: 12 },
  ];
  s.getRow(1).font = { bold: true };
  s.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4E0' } };

  for (const f of datos.filas) {
    s.addRow({
      codigo: f.codigo,
      descripcion: f.descripcion,
      categoria: f.categoria ?? '',
      marca: f.marca ?? '',
      proveedor: f.proveedor ?? '',
      tipo_venta: f.tipo_venta,
      precio_costo_usd: r2(f.precio_costo_usd),
      precio_venta_usd: r2(f.precio_venta_usd),
      iva_pct: f.iva_pct,
      stock_actual: f.stock_actual,
      stock_minimo: f.stock_minimo,
      valor_costo_usd: f.valor_costo_usd,
      valor_venta_usd: f.valor_venta_usd,
      estado: f.controla_stock === 0
        ? 'SIN CONTROL'
        : (f.stock_actual <= f.stock_minimo ? 'STOCK BAJO' : 'OK'),
    });
  }
  s.autoFilter = { from: 'A1', to: 'N1' };

  const s2 = wb.addWorksheet('Totales');
  s2.columns = [
    { header: 'Concepto', key: 'c', width: 30 },
    { header: 'Valor', key: 'v', width: 20 },
  ];
  s2.getRow(1).font = { bold: true };
  s2.addRow({ c: 'Productos', v: datos.totales.productos });
  s2.addRow({ c: 'Unidades en existencia', v: datos.totales.unidades });
  s2.addRow({ c: 'Valor a costo (USD)', v: datos.totales.valor_costo_usd });
  s2.addRow({ c: 'Valor a venta (USD)', v: datos.totales.valor_venta_usd });
  s2.addRow({ c: 'Utilidad potencial (USD)', v: datos.totales.utilidad_potencial_usd });
  s2.addRow({ c: 'Productos en stock bajo', v: datos.totales.stock_bajo });

  return (await wb.xlsx.writeBuffer()) as unknown as Buffer;
}

/* ------------------------------------------------------------------ */
/* EXPORTACION A PDF                                                  */
/* ------------------------------------------------------------------ */

export function ventasPDF(rango: RangoReporte): Promise<Buffer> {
  const datos = reporteVentas(rango);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36 });
    const trozos: Buffer[] = [];
    doc.on('data', (c: Buffer) => trozos.push(c));
    doc.on('end', () => resolve(Buffer.concat(trozos)));
    doc.on('error', reject);

    // Encabezado
    doc.fontSize(18).font('Helvetica-Bold').text('REPORTE DE VENTAS', { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(9).font('Helvetica').fillColor('#555555')
      .text(`Periodo: ${rango.desde} al ${rango.hasta}`, { align: 'center' })
      .text(`Generado: ${fechaLegible(new Date().toISOString())}`, { align: 'center' });
    doc.moveDown(1);
    doc.fillColor('#000000');

    // Resumen
    doc.fontSize(12).font('Helvetica-Bold').text('RESUMEN');
    doc.moveDown(0.4);
    const r = datos.resumen;
    const resumen: [string, string][] = [
      ['Cantidad de ventas', String(r.ventas)],
      ['Total USD', `$${r2(r.total_usd).toFixed(2)}`],
      ['Total VES', `Bs. ${r2(r.total_ves).toFixed(2)}`],
      ['Subtotal USD', `$${r2(r.subtotal_usd).toFixed(2)}`],
      ['Descuentos USD', `$${r2(r.descuento_usd).toFixed(2)}`],
      ['Impuestos USD', `$${r2(r.impuesto_usd).toFixed(2)}`],
      ['Costo USD', `$${r2(r.costo_usd).toFixed(2)}`],
      ['Utilidad USD', `$${r2(r.utilidad_usd).toFixed(2)}`],
      ['Margen %', `${r.margen_pct}%`],
      ['Ticket promedio', `$${r2(r.ticket_promedio_usd).toFixed(2)}`],
      ['Ventas anuladas', String(r.anuladas)],
    ];
    resumen.forEach(([k, v]) => {
      doc.fontSize(10).font('Helvetica').text(`${k}:`, { continued: true, width: 220 });
      doc.font('Helvetica-Bold').text(v, { width: 250 });
    });

    // Ventas por dia
    doc.moveDown(1);
    doc.fontSize(12).font('Helvetica-Bold').text('VENTAS POR DIA');
    doc.moveDown(0.4);
    thisRow(doc, ['Dia', 'Ventas', 'Total USD', 'Total VES', 'IVA USD']);
    datos.por_dia.forEach((d: any) => {
      thisRow(doc, [
        d.dia,
        String(d.ventas),
        `$${r2(d.total_usd).toFixed(2)}`,
        `Bs. ${r2(d.total_ves).toFixed(2)}`,
        `$${r2(d.impuesto_usd).toFixed(2)}`,
      ]);
    });

    // Productos
    doc.moveDown(1);
    doc.fontSize(12).font('Helvetica-Bold').text('PRODUCTOS VENDIDOS');
    doc.moveDown(0.4);
    thisRow(doc, ['Codigo', 'Descripcion', 'Unid.', 'Total USD', 'Utilidad USD']);
    datos.por_producto.slice(0, 40).forEach((p: any) => {
      thisRow(doc, [
        p.codigo,
        String(p.descripcion).slice(0, 34),
        r2(p.unidades).toFixed(2),
        `$${r2(p.total_usd).toFixed(2)}`,
        `$${r2(p.total_usd - p.costo_usd).toFixed(2)}`,
      ]);
    });

    // Pie
    doc.moveDown(1);
    doc.fontSize(8).fillColor('#888888')
      .text('Panaderia POS - reporte generado automaticamente', { align: 'center' });

    doc.end();
  });
}

export function inventarioPDF(): Promise<Buffer> {
  const datos = reporteInventario();
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 30 });
    const trozos: Buffer[] = [];
    doc.on('data', (c: Buffer) => trozos.push(c));
    doc.on('end', () => resolve(Buffer.concat(trozos)));
    doc.on('error', reject);

    doc.fontSize(16).font('Helvetica-Bold').text('REPORTE DE INVENTARIO', { align: 'center' });
    doc.fontSize(9).font('Helvetica').fillColor('#555555')
      .text(`Generado: ${fechaLegible(new Date().toISOString())}`, { align: 'center' });
    doc.moveDown(1);
    doc.fillColor('#000000');

    thisRow(doc, ['Codigo', 'Descripcion', 'Marca', 'Proveedor', 'Costo $', 'Venta $', '%IVA', 'Stock', 'Valor $']);
    datos.filas.forEach((f: any) => {
      thisRow(doc, [
        f.codigo,
        String(f.descripcion).slice(0, 30),
        String(f.marca ?? '-').slice(0, 14),
        String(f.proveedor ?? '-').slice(0, 20),
        r2(f.precio_costo_usd).toFixed(2),
        r2(f.precio_venta_usd).toFixed(2),
        String(f.iva_pct),
        f.controla_stock === 0 ? 'S/C' : r3(f.stock_actual).toString(),
        f.controla_stock === 0 ? '-' : r2(f.valor_costo_usd).toFixed(2),
      ]);
    });

    doc.moveDown(1);
    doc.fontSize(11).font('Helvetica-Bold').text(
      `Total a costo: $${datos.totales.valor_costo_usd.toFixed(2)}   |   ` +
      `Total a venta: $${datos.totales.valor_venta_usd.toFixed(2)}   |   ` +
      `Alertas de stock: ${datos.totales.stock_bajo}`
    );

    doc.end();
  });
}

/** Dibuja una fila de tabla simple con bordes en el PDF. */
function thisRow(doc: PDFKit.PDFDocument, celdas: string[]) {
  const y = doc.y;
  const ancho = (doc.page.width - doc.page.margins.left - doc.page.margins.right) / celdas.length;
  doc.fontSize(7.5).font('Helvetica');
  celdas.forEach((celda, i) => {
    doc
      .fillColor(i === 0 ? '#333333' : '#000000')
      .text(celda, doc.page.margins.left + i * ancho, y, {
        width: ancho - 4,
        lineBreak: false,
        ellipsis: true,
      });
  });
  doc
    .moveTo(doc.page.margins.left, y + 10)
    .lineTo(doc.page.width - doc.page.margins.right, y + 10)
    .strokeColor('#dddddd')
    .stroke();
  doc.fillColor('#000000').y = y + 13;
}

/** Reporte Z (cierre de dia) en PDF. */
export function cierreDiaPDF(fecha: string = hoyISO()): Promise<Buffer> {
  const db = getDb();
  const desde = `${fecha} 00:00:00`;
  const hasta = `${fecha} 23:59:59`;

  const totales = db
    .prepare(
      `SELECT COUNT(*) AS ventas, COALESCE(SUM(total_usd),0) AS total_usd,
              COALESCE(SUM(total_ves),0) AS total_ves,
              COALESCE(SUM(impuesto_usd),0) AS impuesto_usd,
              COALESCE(SUM(descuento_usd),0) AS descuento_usd,
              COALESCE(SUM(costo_total_usd),0) AS costo_usd
       FROM ventas WHERE estado='completada' AND fecha BETWEEN ? AND ?`
    )
    .get(desde, hasta) as any;

  const porPago = db
    .prepare(
      `SELECT p.metodo, COUNT(DISTINCT p.venta_id) AS ops, COALESCE(SUM(p.monto_usd),0) AS total_usd
       FROM pagos_venta p JOIN ventas v ON v.id=p.venta_id
       WHERE v.estado='completada' AND v.fecha BETWEEN ? AND ?
       GROUP BY p.metodo`
    )
    .all(desde, hasta) as any[];

  const porCajero = db
    .prepare(
      `SELECT u.nombre, COUNT(*) AS ventas, COALESCE(SUM(v.total_usd),0) AS total_usd
       FROM ventas v JOIN usuarios u ON u.id=v.usuario_id
       WHERE v.estado='completada' AND v.fecha BETWEEN ? AND ?
       GROUP BY u.nombre`
    )
    .all(desde, hasta) as any[];

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });
    const trozos: Buffer[] = [];
    doc.on('data', (c: Buffer) => trozos.push(c));
    doc.on('end', () => resolve(Buffer.concat(trozos)));
    doc.on('error', reject);

    doc.fontSize(16).font('Helvetica-Bold').text('REPORTE Z - CIERRE DE DIA', { align: 'center' });
    doc.fontSize(10).font('Helvetica').text(`Fecha: ${fecha}`, { align: 'center' });
    doc.moveDown(1.2);

    doc.fontSize(12).font('Helvetica-Bold').text('VENTAS');
    doc.moveDown(0.4);
    const filas: [string, string][] = [
      ['Numero de ventas', String(totales.ventas)],
      ['Total USD', `$${r2(totales.total_usd).toFixed(2)}`],
      ['Total VES', `Bs. ${r2(totales.total_ves).toFixed(2)}`],
      ['Impuestos', `$${r2(totales.impuesto_usd).toFixed(2)}`],
      ['Descuentos', `$${r2(totales.descuento_usd).toFixed(2)}`],
      ['Costo', `$${r2(totales.costo_usd).toFixed(2)}`],
      ['Utilidad', `$${r2(totales.total_usd - totales.costo_usd).toFixed(2)}`],
    ];
    filas.forEach(([k, v]) => {
      doc.font('Helvetica').text(`${k}:`, { continued: true, width: 200 });
      doc.font('Helvetica-Bold').text(v, { width: 200 });
    });

    doc.moveDown(1);
    doc.fontSize(12).font('Helvetica-Bold').text('POR FORMA DE PAGO');
    doc.moveDown(0.4);
    thisRow(doc, ['Forma', 'Operaciones', 'Total USD']);
    porPago.forEach((p) =>
      thisRow(doc, [ETIQUETAS_PAGO[p.metodo] ?? p.metodo, String(p.ops), `$${r2(p.total_usd).toFixed(2)}`])
    );

    doc.moveDown(1);
    doc.fontSize(12).font('Helvetica-Bold').text('POR CAJERO');
    doc.moveDown(0.4);
    thisRow(doc, ['Cajero', 'Ventas', 'Total USD']);
    porCajero.forEach((c) => thisRow(doc, [c.nombre, String(c.ventas), `$${r2(c.total_usd).toFixed(2)}`]));

    doc.end();
  });
}
