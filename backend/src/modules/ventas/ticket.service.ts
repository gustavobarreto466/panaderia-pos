import net from 'net';
import { datosTicket } from './ventas.service';
import { getConfig } from '../moneda/moneda.service';

/**
 * GENERACION DE TICKETS DE VENTA
 *
 * Dos vias de impresión:
 *
 *  A) IMPRESION VIA NAVEGADOR (recomendada, sin drivers)
 *     Genera un HTML autocontenido con CSS @page de 58mm o 80mm.
 *     La PC cliente lo abre y el usuario imprime en la impresora termica
 *     que tenga instalada en Windows. Funciona en cualquier impresora.
 *
 *  B) IMPRESION DIRECTA ESC/POS POR RED (sin PC, ideal para caja)
 *     Genera los bytes ESC/POS y los envia por TCP al puerto 9100 de la
 *     impresora termica conectada a la red (192.168.1.x:9100).
 */

export interface TicketOpciones {
  ancho?: '58' | '80';
  copias?: number;
  imprimirIva?: boolean;
  mensajePie?: string;
  negocio?: {
    nombre: string;
    rif?: string;
    direccion?: string;
    telefono?: string;
  };
}

function datosNegocio(): TicketOpciones['negocio'] {
  return {
    nombre: getConfig('NEGOCIO_NOMBRE', 'Panaderia'),
    rif: getConfig('NEGOCIO_RIF', ''),
    direccion: getConfig('NEGOCIO_DIRECCION', ''),
    telefono: getConfig('NEGOCIO_TELEFONO', ''),
  };
}

/** Formatea un monto con separador de miles. */
function fmt(n: number, decimales = 2): string {
  return Number(n || 0)
    .toFixed(decimales)
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    .replace('.', ',');
}

function fechaBonita(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('es-VE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(d);
}

/**
 * Genera el HTML del ticket para imprimir desde el navegador.
 * El ancho define el @page size: 58mm (48mm utiles) u 80mm (72mm utiles).
 */
export function ticketHTML(ventaId: number, opciones: TicketOpciones = {}): string {
  const { venta, detalle, cajero } = datosTicket(ventaId);
  const ancho = opciones.ancho ?? (getConfig('TICKET_ANCHO', '58') as '58' | '80');
  const negocio = opciones.negocio ?? datosNegocio();
  const imprimirIva = opciones.imprimirIva ?? getConfig('TICKET_MOSTRAR_IVA', '1') === '1';
  const pie = opciones.mensajePie ?? getConfig('TICKET_PIE', '¡Gracias por su compra!');
  const facturaId = Number(venta.factura_id ?? Math.max(Number(venta.id) - 1, 0));

  // Ancho util de la banda (48 mm utiles en papel de 58 mm, 72 mm en 80 mm)
  const util = ancho === '58' ? 48 : 72;
  const tamFuente = ancho === '58' ? 10 : 12;

  const filas = detalle
    .map((d: any) => {
      const cantidad = d.tipo_venta === 'peso' ? `${fmt(d.cantidad, 3)} kg` : fmt(d.cantidad, 0);
      const totalBs = fmt(d.total_ves);
      const totalUsd = fmt(d.total_usd);
      return `
      <tr>
        <td class="desc">
          <div class="d1">${escapar(d.descripcion)}</div>
          <div class="d2">${cantidad} x REF ${fmt(d.precio_unitario_usd)}${d.descuento_pct > 0 ? ` -${fmt(d.descuento_pct, 0)}%` : ''}</div>
        </td>
        <td class="num">${totalBs}</td>
      </tr>
      <tr class="sub">
        <td></td>
        <td class="num">REF ${totalUsd}</td>
      </tr>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Factura #${facturaId} - ${escapar(venta.numero)}</title>
<style>
  @page { size: ${ancho}mm auto; margin: 2mm 2mm 3mm 2mm; }
  * { box-sizing: border-box; }
  body {
    width: ${util}mm;
    margin: 0 auto;
    padding: 0;
    font-family: "Consolas", "Courier New", monospace;
    font-size: ${tamFuente}px;
    line-height: 1.25;
    color: #000;
  }
  h1 { text-align: center; font-size: ${tamFuente + 3}px; margin: 0 0 2px; text-transform: uppercase; }
  .centrado { text-align: center; }
  .sep { border-top: 1px dashed #000; margin: 4px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 1px 0; vertical-align: top; }
  .num { text-align: right; white-space: nowrap; }
  .cli { white-space: normal; overflow-wrap: anywhere; }
  .d1 { font-weight: bold; overflow-wrap: anywhere; }
  .d2 { font-size: ${tamFuente - 1}px; }
  .sub td { font-size: ${tamFuente - 2}px; color: #333; }
  .total td { font-size: ${tamFuente + 2}px; font-weight: bold; border-top: 1px solid #000; padding-top: 3px; }
  .doble { font-weight: bold; font-size: ${tamFuente + 1}px; }
  .nota { font-size: ${tamFuente - 2}px; }
  @media print { .no-print { display: none !important; } }
  .no-print { text-align: center; margin-bottom: 8px; }
  .no-print button { font-size: 15px; padding: 8px 18px; margin: 0 6px; cursor: pointer; }
</style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()">IMPRIMIR</button>
    <button onclick="window.close()">CERRAR</button>
  </div>

  <h1>${escapar(negocio?.nombre || 'Panaderia')}</h1>
  ${negocio?.rif ? `<div class="centrado nota">RIF: ${escapar(negocio.rif)}</div>` : ''}
  ${negocio?.direccion ? `<div class="centrado nota">${escapar(negocio.direccion)}</div>` : ''}
  ${negocio?.telefono ? `<div class="centrado nota">Tel: ${escapar(negocio.telefono)}</div>` : ''}
  <div class="sep"></div>

  <table>
    <tr><td>Factura</td><td class="num">#${facturaId}</td></tr>
    <tr><td>Ticket</td><td class="num">${escapar(venta.numero)}</td></tr>
    <tr><td>Fecha</td><td class="num">${fechaBonita(venta.fecha)}</td></tr>
    <tr><td>Cajero</td><td class="num">${escapar(cajero)}</td></tr>
    <tr><td>Cliente</td><td class="num cli">${escapar(venta.cliente || 'P/consumidor')}</td></tr>
    ${venta.documento ? `<tr><td>Cedula</td><td class="num">${escapar(venta.documento)}</td></tr>` : ''}
  </table>
  <div class="sep"></div>

  <table>${filas}</table>
  <div class="sep"></div>

  <table>
    <tr><td>Items</td><td class="num">${detalle.length}</td></tr>
    <tr><td>Subtotal</td><td class="num">${fmt(venta.subtotal_ves)}</td></tr>
    ${venta.descuento_ves ? `<tr><td>Descuento</td><td class="num">- ${fmt(venta.descuento_ves)}</td></tr>` : ''}
    ${imprimirIva ? `<tr><td>IVA (${fmt((venta.impuesto_usd / Math.max(venta.subtotal_usd - venta.descuento_usd, 0.0001)) * 100, 0)}%)</td><td class="num">${fmt(venta.impuesto_ves)}</td></tr>` : ''}
    <tr class="total"><td>TOTAL Bs.</td><td class="num">${fmt(venta.total_ves)}</td></tr>
    <tr class="doble"><td>TOTAL VALOR REF</td><td class="num">REF ${fmt(venta.total_usd)}</td></tr>
  </table>
  <div class="sep"></div>

  <div class="centrado" style="margin-top:4px">${escapar(pie)}</div>
  <div class="centrado nota">*** ${escapar(venta.numero)} ***</div>
</body>
</html>`;
}

function escapar(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Genera los bytes ESC/POS para una impresora termica de red.
 * El ancho define los bytes por linea: 32 (58mm) o 48 (80mm).
 */
export function ticketEscPos(ventaId: number, opciones: TicketOpciones = {}): Buffer {
  const { venta, detalle, cajero } = datosTicket(ventaId);
  const ancho = opciones.ancho ?? (getConfig('TICKET_ANCHO', '58') as '58' | '80');
  const negocio = opciones.negocio ?? datosNegocio();
  const cols = ancho === '58' ? 32 : 48;
  const pie = opciones.mensajePie ?? getConfig('TICKET_PIE', '¡Gracias por su compra!');
  const facturaId = Number(venta.factura_id ?? Math.max(Number(venta.id) - 1, 0));

  const out: Buffer[] = [];
  const cmd = (bytes: number[]) => out.push(Buffer.from(bytes));

  // ESC @  -> reset
  cmd([0x1b, 0x40]);
  // ESC a 1 -> centrado
  cmd([0x1b, 0x61, 0x01]);
  // En 58 mm el titulo va solo a doble alto para no cortar el nombre del negocio
  cmd([0x1b, 0x21, ancho === '58' ? 0x10 : 0x11]);

  const linea = (texto = '') => out.push(Buffer.from(texto + '\n', 'latin1'));
  const dosColumnas = (izq: string, der: string) => {
    const derecha = der.length > cols - 2 ? der.slice(-(cols - 2)) : der;
    const maxIzq = Math.max(cols - derecha.length - 1, 1);
    const izquierda = izq.length > maxIzq ? izq.slice(0, maxIzq) : izq;
    linea(izquierda + ' '.repeat(Math.max(cols - izquierda.length - derecha.length, 0)) + derecha);
  };
  const centrar = (texto: string) => {
    const t = texto.length > cols ? texto.slice(0, cols) : texto;
    const espacio = Math.max(Math.floor((cols - t.length) / 2), 0);
    linea(' '.repeat(espacio) + t);
  };

  centrar((negocio?.nombre || 'PANADERIA').toUpperCase());
  cmd([0x1b, 0x21, 0x00]); // tamano normal
  if (negocio?.rif) centrar(`RIF: ${negocio.rif}`);
  if (negocio?.direccion) centrar(negocio.direccion);
  if (negocio?.telefono) centrar(`Tel: ${negocio.telefono}`);
  linea('-'.repeat(cols));

  dosColumnas('FACTURA', '#' + facturaId);
  dosColumnas('TICKET', venta.numero);
  dosColumnas('FECHA', fechaBonita(venta.fecha));
  dosColumnas('CAJERO', cajero);
  dosColumnas('CLIENTE', venta.cliente || 'P/consumidor');
  if (venta.documento) dosColumnas('CEDULA', venta.documento);
  linea('-'.repeat(cols));

  for (const d of detalle as any[]) {
    const cant = d.tipo_venta === 'peso' ? `${fmt(d.cantidad, 3)}kg` : fmt(d.cantidad, 0);
    const nombre = d.descripcion.slice(0, cols);
    cmd([0x1b, 0x21, 0x10]); // emphasized
    linea(nombre);
    cmd([0x1b, 0x21, 0x00]);
    dosColumnas(`  ${cant} x REF ${fmt(d.precio_unitario_usd)}`, fmt(d.total_ves));
  }
  linea('-'.repeat(cols));

  dosColumnas('ITEMS', String(detalle.length));
  dosColumnas('SUBTOTAL', fmt(venta.subtotal_ves));
  if (venta.descuento_ves) dosColumnas('DESCUENTO', '- ' + fmt(venta.descuento_ves));
  dosColumnas('IVA', fmt(venta.impuesto_ves));

  cmd([0x1b, 0x21, ancho === '58' ? 0x10 : 0x11]);
  dosColumnas('TOTAL Bs.', fmt(venta.total_ves));
  dosColumnas('TOTAL VALOR REF', 'REF ' + fmt(venta.total_usd));
  cmd([0x1b, 0x21, 0x00]);
  linea('-'.repeat(cols));

  centrar(pie);
  centrar(`*** ${venta.numero} ***`);
  linea('');
  linea('');

  // GS V 0 -> corte parcial
  cmd([0x1d, 0x56, 0x00]);

  return Buffer.concat(out);
}

/**
 * Envia los bytes ESC/POS a una impresora termica conectada a la red local.
 * Protocolo estandar: TCP puerto 9100 (raw).
 */
export function imprimirEnRed(
  ip: string,
  buffer: Buffer,
  puerto = 9100,
  timeoutMs = 8000
): Promise<{ ok: boolean; mensaje: string }> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let resuelto = false;

    const fin = (ok: boolean, mensaje: string) => {
      if (resuelto) return;
      resuelto = true;
      socket.destroy();
      ok ? resolve({ ok, mensaje }) : reject(new Error(mensaje));
    };

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => fin(false, `Tiempo de espera agotado al conectar con ${ip}:${puerto}`));
    socket.on('error', (err: any) => fin(false, `No se pudo conectar con la impresora ${ip}:${puerto}. ${err.message}`));
    socket.on('close', () => fin(true, `Ticket enviado a ${ip}:${puerto}`));

    socket.connect(puerto, ip, () => {
      socket.write(buffer, () => {
        // Le damos un margen para que la impresora procese antes de cerrar
        setTimeout(() => fin(true, `Ticket enviado a ${ip}:${puerto}`), 150);
      });
    });
  });
}

/** Lista de impresoras configuradas. */
export function listarImpresoras() {
  const { getDb } = require('../db/database');
  return getDb().prepare('SELECT * FROM impresoras ORDER BY nombre').all();
}
