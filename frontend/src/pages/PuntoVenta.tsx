import { useEffect, useState, useRef } from 'react';
import api from '../services/api';
import { useMoneda } from '../context/MonedaContext';
import { formatearTecla, normalizarTeclaEvento, useHotkeys } from '../context/HotkeysContext';
import { Modal } from '../components/Modal';
import './pos.css';

interface Producto {
  id: number;
  codigo: string;
  codigo_barras: string | null;
  descripcion: string;
  precio_venta_usd: number;
  iva_pct: number;
  tipo_venta: 'unidad' | 'peso';
  unidad_medida: string;
  stock_actual: number;
  controla_stock?: number;
  acceso_rapido: number;
  categoria_nombre?: string;
}

interface ItemCarrito {
  producto: Producto;
  cantidad: number;
  precio: number;
  descuento_pct: number;
}

interface Cliente {
  id: number;
  cedula: string;
  nombre: string;
  apellido: string;
  telefono: string | null;
  activo: number;
}

const CLIENTE_NUEVO_VACIO = { nombre: '', apellido: '', telefono: '' };

// La tarjeta es la forma de pago mas usada: va primero y queda seleccionada
// por defecto al abrir el punto de venta.
const METODOS_PAGO = ['tarjeta', 'efectivo', 'transferencia', 'pago_movil', 'efectivo_tarjeta'] as const;
type MetodoPago = (typeof METODOS_PAGO)[number];

const ETIQUETAS_PAGO: Record<MetodoPago, string> = {
  efectivo: 'EFECTIVO',
  tarjeta: 'TARJETA',
  transferencia: 'TRANSFERENCIA',
  pago_movil: 'PAGO MOVIL',
  efectivo_tarjeta: 'EFECTIVO + TARJETA',
};

const ACCIONES_HOTKEY_PAGO: Record<MetodoPago, string> = {
  efectivo: 'pago_efectivo',
  tarjeta: 'pago_tarjeta',
  transferencia: 'pago_transferencia',
  pago_movil: 'pago_movil',
  efectivo_tarjeta: 'pago_mixto',
};

function accionHotkeyPago(metodo: MetodoPago): string {
  return ACCIONES_HOTKEY_PAGO[metodo];
}

/** Acepta montos y pesos con punto o coma decimal, incluso separador de miles. */
function parsearNumero(texto: string): number {
  const limpio = String(texto ?? '').trim().replace(/\s/g, '');
  if (!limpio) return NaN;

  const ultimaComa = limpio.lastIndexOf(',');
  const ultimoPunto = limpio.lastIndexOf('.');
  if (ultimaComa >= 0 && ultimoPunto >= 0) {
    return ultimaComa > ultimoPunto
      ? Number(limpio.replace(/\./g, '').replace(',', '.'))
      : Number(limpio.replace(/,/g, ''));
  }
  if (ultimaComa >= 0) return Number(limpio.replace(',', '.'));
  return Number(limpio);
}

/**
 * Redondeo half-up identico al del backend (`backend/src/utils/decimal.ts`).
 * Mantener la misma formula es clave: si la caja y el servidor redondean
 * distinto, el total puede diferir por centimos y el cobro se rechaza.
 */
function redondear(valor: number, decimales = 2): number {
  if (!Number.isFinite(valor)) return 0;
  const factor = Math.pow(10, decimales);
  const signo = valor < 0 ? -1 : 1;
  const v = Math.abs(valor);
  return (signo * Math.round((v + Number.EPSILON * v) * factor)) / factor;
}

const r4 = (v: number): number => redondear(v, 4);
const r2 = (v: number): number => redondear(v, 2);

export default function PuntoVenta() {
  const { moneda, usdAVes } = useMoneda();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [carrito, setCarrito] = useState<ItemCarrito[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [codigoEscaneo, setCodigoEscaneo] = useState('');
  const [mensajeEscaner, setMensajeEscaner] = useState<{
    tipo: 'ok' | 'danger';
    texto: string;
  } | null>(null);
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('tarjeta');
  const [montoRecibido, setMontoRecibido] = useState('');
  const [procesando, setProcesando] = useState(false);
  const [ticketUrl, setTicketUrl] = useState<string | null>(null);
  const [modalImprimir, setModalImprimir] = useState(false);
  const [modalAyuda, setModalAyuda] = useState(false);
  const [pesoEditando, setPesoEditando] = useState<number | null>(null);
  const [pesoTexto, setPesoTexto] = useState('');
  const [ultimaVenta, setUltimaVenta] = useState<{
    id: number;
    facturaId: number;
    totalUsd: number;
    totalVes: number;
  } | null>(null);
  const { hotkeys, tecla, etiqueta } = useHotkeys();

  // --- Identificacion del cliente al cobrar ---
  const [modalCliente, setModalCliente] = useState(false);
  const [cedula, setCedula] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [buscado, setBuscado] = useState(false);
  const [clienteEncontrado, setClienteEncontrado] = useState<Cliente | null>(null);
  const [clienteNuevo, setClienteNuevo] = useState({ ...CLIENTE_NUEVO_VACIO });
  const [errorCliente, setErrorCliente] = useState('');

  const buscaRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const colaCodigosRef = useRef<string[]>([]);
  const procesandoCodigoRef = useRef(false);
  const mensajeEscanerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cedulaRef = useRef<HTMLInputElement>(null);
  const cobrarRef = useRef<HTMLButtonElement>(null);
  const nombreRef = useRef<HTMLInputElement>(null);
  const apellidoRef = useRef<HTMLInputElement>(null);
  const recibidoRef = useRef<HTMLInputElement>(null);
  const pesoInputRef = useRef<HTMLInputElement>(null);
  const cancelarPesoRef = useRef(false);
  const keyHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});

  useEffect(() => {
    cargarProductos();
    buscaRef.current?.focus();
  }, []);

  useEffect(() => {
    return () => {
      if (mensajeEscanerTimerRef.current) {
        clearTimeout(mensajeEscanerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (pesoEditando !== null) {
      pesoInputRef.current?.focus();
      pesoInputRef.current?.select();
    }
  }, [pesoEditando]);

  async function cargarProductos() {
    const r = await api.get('/catalogos/productos', { params: { activo: 1, limite: 1000 } });
    setProductos(r.data?.data || []);
  }

  function filtrarProductos(texto: string): Producto[] {
    const q = texto.trim().toLowerCase();
    if (!q) return productos;
    return productos.filter(
      (p) =>
        p.codigo.toLowerCase().includes(q) ||
        Boolean(p.codigo_barras?.toLowerCase().includes(q)) ||
        p.descripcion.toLowerCase().includes(q)
    );
  }

  const filtrados = filtrarProductos(busqueda);
  const rapidos = productos.filter((p) => p.acceso_rapido === 1);

  function agregar(producto: Producto) {
    setCarrito((prev) => {
      const existente = prev.find((i) => i.producto.id === producto.id);
      if (existente) {
        return prev.map((i) =>
          i.producto.id === producto.id ? { ...i, cantidad: i.cantidad + (producto.tipo_venta === 'peso' ? 0.1 : 1) } : i
        );
      }
      return [...prev, { producto, cantidad: producto.tipo_venta === 'peso' ? 0.25 : 1, precio: producto.precio_venta_usd, descuento_pct: 0 }];
    });
  }

  function mostrarMensajeEscaner(tipo: 'ok' | 'danger', texto: string) {
    if (mensajeEscanerTimerRef.current) clearTimeout(mensajeEscanerTimerRef.current);
    setMensajeEscaner({ tipo, texto });
    mensajeEscanerTimerRef.current = setTimeout(() => {
      setMensajeEscaner(null);
      mensajeEscanerTimerRef.current = null;
    }, 3500);
  }

  async function buscarProductoPorBarcode(codigo: string): Promise<Producto> {
    const limpio = codigo.trim();
    if (!limpio) throw new Error('Codigo vacio');

    const local = productos.find(
      (p) => p.codigo_barras && p.codigo_barras.toLowerCase() === limpio.toLowerCase()
    );
    if (local) return local;

    // Compatibilidad: si el producto aun no tiene codigo de barras asignado,
    // el lector tambien puede usar el codigo interno como respaldo.
    const localCodigo = productos.find(
      (p) => p.codigo.toLowerCase() === limpio.toLowerCase()
    );
    if (localCodigo) return localCodigo;

    const r = await api.get(`/catalogos/productos/codigo-barras/${encodeURIComponent(limpio)}`);
    const producto = r.data?.data as Producto;
    setProductos((prev) =>
      prev.some((p) => p.id === producto.id)
        ? prev.map((p) => (p.id === producto.id ? producto : p))
        : [...prev, producto]
    );
    return producto;
  }

  async function procesarCodigoBarras(codigo: string) {
    const limpio = codigo.trim();
    if (!limpio) return;
    try {
      const producto = await buscarProductoPorBarcode(limpio);
      agregar(producto);
      mostrarMensajeEscaner('ok', `${producto.descripcion} agregado al carrito`);
    } catch (e: any) {
      const mensaje =
        e.response?.data?.error?.mensaje ||
        (e.response?.status === 404
          ? `El codigo "${limpio}" no esta registrado en ningun producto`
          : 'No se pudo buscar el codigo de barras');
      mostrarMensajeEscaner('danger', mensaje);
    }
  }

  async function encolarCodigoBarras(codigo: string) {
    const limpio = codigo.trim();
    if (!limpio) return;
    colaCodigosRef.current.push(limpio);
    if (procesandoCodigoRef.current) return;

    procesandoCodigoRef.current = true;
    try {
      while (colaCodigosRef.current.length) {
        const siguiente = colaCodigosRef.current.shift();
        if (siguiente) await procesarCodigoBarras(siguiente);
      }
    } finally {
      procesandoCodigoRef.current = false;
    }
  }

  /**
   * El buscador tambien acepta el lector: si el texto coincide con un codigo
   * de barras exacto lo agrega; si es un codigo numerico desconocido consulta
   * la API (util cuando el producto se creo en otra caja).
   */
  function manejarEnterBusqueda(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return;
    e.preventDefault();

    const valor = e.currentTarget.value.trim();
    if (!valor) return;

    const exactoBarras = productos.find(
      (p) => p.codigo_barras && p.codigo_barras.toLowerCase() === valor.toLowerCase()
    );
    if (exactoBarras) {
      agregar(exactoBarras);
      setBusqueda('');
      return;
    }

    const exactoCodigo = productos.find((p) => p.codigo.toLowerCase() === valor.toLowerCase());
    if (exactoCodigo) {
      agregar(exactoCodigo);
      setBusqueda('');
      return;
    }

    const encontrados = filtrarProductos(valor);
    if (encontrados.length === 1) {
      agregar(encontrados[0]);
      setBusqueda('');
      return;
    }

    const pareceCodigo = /^[A-Za-z0-9._+-]{4,}$/.test(valor);
    if (/^\d{4,}$/.test(valor) || (encontrados.length === 0 && pareceCodigo)) {
      setBusqueda('');
      void encolarCodigoBarras(valor);
    }
  }

  function enfocarEscaner() {
    scanRef.current?.focus();
    scanRef.current?.select();
  }

  function cambiarCantidad(id: number, delta: number) {
    setCarrito((prev) =>
      prev
        .map((i) =>
          i.producto.id === id ? { ...i, cantidad: Math.max(i.producto.tipo_venta === 'peso' ? 0.001 : 1, i.cantidad + delta) } : i
        )
        .filter((i) => i.cantidad > 0)
    );
  }

  function abrirEditorPeso(item: ItemCarrito) {
    if (item.producto.tipo_venta !== 'peso') return;
    cancelarPesoRef.current = false;
    setPesoTexto(item.cantidad.toFixed(3));
    setPesoEditando(item.producto.id);
  }

  function parsearPeso(texto: string): number {
    return parsearNumero(texto);
  }

  function confirmarPeso(id: number) {
    if (cancelarPesoRef.current) {
      cancelarPesoRef.current = false;
      setPesoEditando(null);
      return;
    }

    const peso = parsearPeso(pesoTexto);
    if (Number.isFinite(peso) && peso > 0) {
      const cantidad = Math.max(0.001, Math.round(peso * 1000) / 1000);
      setCarrito((prev) => prev.map((i) => (i.producto.id === id ? { ...i, cantidad } : i)));
    }
    setPesoEditando(null);
  }

  function cancelarPeso() {
    cancelarPesoRef.current = true;
    setPesoEditando(null);
  }

  function quitar(id: number) {
    if (pesoEditando === id) setPesoEditando(null);
    setCarrito((prev) => prev.filter((i) => i.producto.id !== id));
  }

  // El calculo replica EXACTAMENTE el del backend (ventas.service.ts):
  // por linea se redondea a 4 decimales la base y a 2 el IVA, y los
  // acumulados se redondean en cada paso. Asi el total que ve el cajero
  // coincide al centimo con el que valida el servidor.
  const calculo = carrito.map((i) => {
    const incluye = moneda?.precios_incluyen_iva ?? true;
    const pct = i.producto.iva_pct || 0;
    const bruto = r4(i.precio * i.cantidad);
    const descLinea = r4(bruto * (i.descuento_pct / 100));
    const factor = incluye && pct > 0 ? 1 + pct / 100 : 1;
    const baseBruta = r4(bruto / factor);
    const descBase = r4(descLinea / factor);
    const base = r4(baseBruta - descBase);
    const iva = r2(base * (pct / 100));
    const totalLinea = r2(base + iva);
    return { baseBruta, descBase, ivaLinea: iva, totalLinea };
  });

  const subtotal = calculo.reduce((a, l) => r4(a + l.baseBruta), 0);
  const descuento = calculo.reduce((a, l) => r4(a + l.descBase), 0);
  const impuesto = calculo.reduce((a, l) => r2(a + l.ivaLinea), 0);
  const total = r2(subtotal - descuento + impuesto);

  const totalCobro = total;
  const totalVes = usdAVes(totalCobro);
  const recibidoUsd = Math.round((parsearNumero(montoRecibido) || 0) * 100) / 100;
  const vueltoUsd = Math.max(recibidoUsd - totalCobro, 0);
  const vueltoVes = usdAVes(vueltoUsd);

  const totalCentavos = Math.round(totalCobro * 100);
  const recibidoCentavos = Math.round(recibidoUsd * 100);
  const efectivoAplicadoCentavos = Math.min(recibidoCentavos, totalCentavos);
  const efectivoAplicado = efectivoAplicadoCentavos / 100;
  const restanteTarjeta = (totalCentavos - efectivoAplicadoCentavos) / 100;
  const vueltoMixto = Math.max(recibidoCentavos - efectivoAplicadoCentavos, 0) / 100;

  /* ===================== CLIENTE ===================== */

  function limpiarModal() {
    setCedula('');
    setBuscado(false);
    setClienteEncontrado(null);
    setClienteNuevo({ ...CLIENTE_NUEVO_VACIO });
    setErrorCliente('');
  }

  function abrirCobro() {
    if (carrito.length === 0 || procesando) return;
    limpiarModal();
    setModalCliente(true);
    setTimeout(() => cedulaRef.current?.focus(), 50);
  }

  function cerrarModal() {
    if (procesando) return;
    setModalCliente(false);
    limpiarModal();
    setTimeout(() => buscaRef.current?.focus(), 50);
  }

  function cambiarCedula(valor: string) {
    setCedula(valor);
    setBuscado(false);
    setClienteEncontrado(null);
    setErrorCliente('');
  }

  async function buscarCliente() {
    const valor = cedula.trim();
    if (!valor) {
      setErrorCliente('Ingrese la cedula del cliente');
      return;
    }
    setBuscando(true);
    setErrorCliente('');
    try {
      const r = await api.get(`/clientes/cedula/${encodeURIComponent(valor)}`);
      const c: Cliente = r.data?.data;
      if (!c.activo) {
        setClienteEncontrado(null);
        setBuscado(false);
        setErrorCliente('El cliente esta inactivo. Consulte al administrador.');
        return;
      }
      setClienteEncontrado(c);
      setBuscado(true);
      setTimeout(() => cobrarRef.current?.focus(), 50);
    } catch (e: any) {
      if (e.response?.status === 404) {
        setClienteEncontrado(null);
        setBuscado(true);
        setTimeout(() => nombreRef.current?.focus(), 50);
      } else {
        setErrorCliente(e.response?.data?.error?.mensaje || 'No se pudo buscar el cliente');
      }
    } finally {
      setBuscando(false);
    }
  }

  async function registrarYCobrar() {
    if (procesando || carrito.length === 0) return;
    if (!clienteNuevo.nombre.trim() || !clienteNuevo.apellido.trim()) {
      setErrorCliente('El nombre y el apellido son obligatorios');
      return;
    }
    setProcesando(true);
    setErrorCliente('');
    try {
      const r = await api.post('/clientes', {
        cedula,
        nombre: clienteNuevo.nombre,
        apellido: clienteNuevo.apellido,
        telefono: clienteNuevo.telefono || null,
      });
      const creado: Cliente = r.data?.data;
      setClienteEncontrado(creado);
      setBuscado(true);
      await ejecutarVenta(creado.id);
    } catch (e: any) {
      if (e.response?.status === 409) {
        const existente = e.response?.data?.error?.detalles?.cliente as Cliente | undefined;
        if (existente?.id && existente.activo) {
          setClienteEncontrado(existente);
          setBuscado(true);
          setErrorCliente('Ese cliente ya estaba registrado. Revise los datos y cobre.');
          setTimeout(() => cobrarRef.current?.focus(), 50);
        } else if (existente?.id) {
          setClienteEncontrado(null);
          setBuscado(false);
          setErrorCliente('El cliente esta inactivo. Consulte al administrador.');
        } else {
          setErrorCliente('Ese cliente ya existe. Busquelo nuevamente por cedula.');
        }
      } else {
        setErrorCliente(e.response?.data?.error?.mensaje || 'No se pudo registrar el cliente');
      }
    } finally {
      setProcesando(false);
    }
  }

  function pagosDeVenta() {
    if (metodoPago === 'efectivo_tarjeta') {
      const pagos: Array<{ metodo: string; monto_usd: number; recibido_usd: number }> = [];

      if (efectivoAplicado > 0) {
        pagos.push({
          metodo: 'efectivo',
          monto_usd: efectivoAplicado,
          recibido_usd: recibidoUsd,
        });
      }
      if (restanteTarjeta > 0) {
        pagos.push({
          metodo: 'tarjeta',
          monto_usd: restanteTarjeta,
          recibido_usd: restanteTarjeta,
        });
      }
      if (pagos.length === 0) {
        pagos.push({ metodo: 'efectivo', monto_usd: totalCobro, recibido_usd: totalCobro });
      }
      return pagos;
    }

    return [
      {
        metodo: metodoPago,
        monto_usd: totalCobro,
        recibido_usd: metodoPago === 'efectivo' ? recibidoUsd : totalCobro,
      },
    ];
  }

  async function ejecutarVenta(clienteId: number) {
    if (procesando || carrito.length === 0) return;
    setProcesando(true);
    setErrorCliente('');
    try {
      const idempotency_key = `pos-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const r = await api.post('/ventas', {
        productos: carrito.map((i) => ({
          producto_id: i.producto.id,
          cantidad: i.cantidad,
          descuento_pct: i.descuento_pct,
        })),
        pagos: pagosDeVenta(),
        cliente_id: clienteId,
        idempotency_key,
      });
      const venta = r.data?.data?.venta;
      const ventaId = Number(venta?.id);
      const facturaId = Number(venta?.factura_id ?? Math.max(ventaId - 1, 0));
      setTicketUrl(String(ventaId));
      setUltimaVenta({
        id: ventaId,
        facturaId,
        totalUsd: Number(venta?.total_usd ?? total),
        totalVes: Number(venta?.total_ves ?? totalVes),
      });
      setCarrito([]);
      setPesoEditando(null);
      setPesoTexto('');
      setMontoRecibido('');
      setModalCliente(false);
      limpiarModal();
      setModalImprimir(true);
      cargarProductos();
    } catch (e: any) {
      setErrorCliente(e.response?.data?.error?.mensaje || 'Error al cobrar la venta');
    } finally {
      setProcesando(false);
    }
  }

  function imprimirTicket() {
    if (ticketUrl) {
      const token = localStorage.getItem('panaderia_token') || '';
      const ancho = moneda?.ticket_ancho ?? '58';
      window.open(
        `/api/ventas/${ticketUrl}/ticket?ancho=${ancho}&token=${encodeURIComponent(token)}`,
        '_blank',
        `width=${ancho === '58' ? 320 : 420},height=700`
      );
    }
  }

  function cerrarPromptImpresion() {
    setModalImprimir(false);
    setTimeout(() => buscaRef.current?.focus(), 50);
  }

  function imprimirYCerrar() {
    imprimirTicket();
    cerrarPromptImpresion();
  }

  /* ===================== ATAJOS DE TECLADO ===================== */

  keyHandlerRef.current = (e: KeyboardEvent) => {
    if (e.repeat) return;

    if (modalImprimir) {
      const objetivo = e.target as HTMLElement | null;
      const esBoton = objetivo?.tagName === 'BUTTON';
      if (e.key === 'Enter' && !esBoton) {
        e.preventDefault();
        imprimirYCerrar();
      }
      return;
    }

    if (modalCliente || modalAyuda) return;

    const teclaEvento = normalizarTeclaEvento(e);
    if (!teclaEvento) return;

    const objetivo = e.target as HTMLElement | null;
    const etiquetaObjetivo = objetivo?.tagName;
    const escribiendo =
      etiquetaObjetivo === 'INPUT' ||
      etiquetaObjetivo === 'TEXTAREA' ||
      etiquetaObjetivo === 'SELECT' ||
      Boolean(objetivo?.isContentEditable);
    const esTeclaFuncion = /^F(?:[1-9]|1[0-2])$/.test(teclaEvento);

    if (escribiendo && !esTeclaFuncion) return;

    const coincide = (accion: string) => tecla(accion) === teclaEvento;
    const consumir = () => {
      e.preventDefault();
      e.stopPropagation();
    };

    if (coincide('cobrar')) {
      consumir();
      abrirCobro();
      return;
    }
    if (coincide('buscar_producto')) {
      consumir();
      buscaRef.current?.focus();
      buscaRef.current?.select();
      return;
    }
    if (coincide('escanear_codigo')) {
      consumir();
      enfocarEscaner();
      return;
    }
    if (coincide('imprimir_ticket')) {
      consumir();
      imprimirTicket();
      return;
    }
    if (coincide('ayuda')) {
      consumir();
      setModalAyuda(true);
      return;
    }
    if (coincide('pago_efectivo')) {
      consumir();
      setMetodoPago('efectivo');
      setTimeout(() => recibidoRef.current?.focus(), 50);
      return;
    }
    if (coincide('pago_tarjeta')) {
      consumir();
      setMetodoPago('tarjeta');
      return;
    }
    if (coincide('pago_transferencia')) {
      consumir();
      setMetodoPago('transferencia');
      return;
    }
    if (coincide('pago_movil')) {
      consumir();
      setMetodoPago('pago_movil');
      return;
    }
    if (coincide('pago_mixto')) {
      consumir();
      setMetodoPago('efectivo_tarjeta');
      setTimeout(() => recibidoRef.current?.focus(), 50);
      return;
    }
  };

  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandlerRef.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  return (
    <div className="pos-layout">
      <div className="pos-productos">
        <div className="pos-header">
          <div className="pos-busqueda-fila">
            <div className="pos-search pos-search-principal">
              <i className="bi bi-search"></i>
              <input
                ref={buscaRef}
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={manejarEnterBusqueda}
                placeholder="Buscar por codigo, nombre o escanear..."
                autoComplete="off"
              />
              {etiqueta('buscar_producto') && <kbd title="Atajo para buscar">{etiqueta('buscar_producto')}</kbd>}
            </div>
            <div className="pos-search pos-scan">
              <i className="bi bi-upc-scan"></i>
              <input
                ref={scanRef}
                value={codigoEscaneo}
                onChange={(e) => setCodigoEscaneo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'Tab' && e.currentTarget.value.trim())) {
                    e.preventDefault();
                    const valor = e.currentTarget.value;
                    setCodigoEscaneo('');
                    void encolarCodigoBarras(valor);
                  }
                }}
                placeholder="Escanear codigo..."
                aria-label="Codigo de barras"
                autoComplete="off"
              />
              {etiqueta('escanear_codigo') && <kbd title="Atajo para escanear">{etiqueta('escanear_codigo')}</kbd>}
            </div>
          </div>
          {mensajeEscaner && (
            <div
              className={`escaneo-msg ${mensajeEscaner.tipo}`}
              role={mensajeEscaner.tipo === 'danger' ? 'alert' : 'status'}
            >
              <i className={`bi ${mensajeEscaner.tipo === 'ok' ? 'bi-check-circle' : 'bi-exclamation-triangle'}`}></i>
              <span>{mensajeEscaner.texto}</span>
            </div>
          )}
          <div className="pos-rapidos">
            {rapidos.map((p) => (
              <button key={p.id} className="rapido-btn" onClick={() => agregar(p)}>
                {p.descripcion}
              </button>
            ))}
          </div>
        </div>

        <div className="productos-grid">
          {filtrados.slice(0, 80).map((p) => (
            <button
              key={p.id}
              className="producto-card"
              onClick={() => agregar(p)}
              title={p.codigo_barras ? `Codigo de barras: ${p.codigo_barras}` : undefined}
            >
              <div className="producto-codigo">{p.codigo}</div>
              <div className="producto-nombre">{p.descripcion}</div>
              <div className="producto-precio">
                <span className="precio-usd">${p.precio_venta_usd.toFixed(2)}</span>
                <span className="precio-ves">Bs. {usdAVes(p.precio_venta_usd).toFixed(2)}</span>
              </div>
              <div className="producto-stock">
                {p.controla_stock === 0
                  ? 'sin control'
                  : `${p.stock_actual.toFixed(p.tipo_venta === 'peso' ? 3 : 0)} ${p.unidad_medida}`}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="pos-carrito">
        <div className="carrito-header">
          <h2><i className="bi bi-cart3"></i> CARRITO</h2>
          <div className="carrito-header-acciones">
            <button className="btn small" onClick={() => setModalAyuda(true)} title="Ver atajos de teclado">
              <i className="bi bi-keyboard"></i> ATAJOS
              {etiqueta('ayuda') && <kbd>{etiqueta('ayuda')}</kbd>}
            </button>
            <span className="cliente-chip"><i className="bi bi-person-badge"></i> Cliente al cobrar</span>
          </div>
        </div>

        <div className="carrito-items">
          {carrito.length === 0 && <div className="carrito-vacio">Sin productos</div>}
          {carrito.map((item) => (
            <div key={item.producto.id} className="carrito-item">
              <div className="item-info">
                <div className="item-nombre">{item.producto.descripcion}</div>
                <div className="item-precio">${item.precio.toFixed(2)} x {item.cantidad.toFixed(item.producto.tipo_venta === 'peso' ? 3 : 0)} {item.producto.unidad_medida}</div>
              </div>
              <div className="item-cant">
                <button onClick={() => cambiarCantidad(item.producto.id, item.producto.tipo_venta === 'peso' ? -0.1 : -1)}>-</button>
                {item.producto.tipo_venta === 'peso' ? (
                  pesoEditando === item.producto.id ? (
                    <input
                      ref={pesoInputRef}
                      className="item-cant-input"
                      type="text"
                      inputMode="decimal"
                      value={pesoTexto}
                      onChange={(e) => setPesoTexto(e.target.value)}
                      onBlur={() => confirmarPeso(item.producto.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          confirmarPeso(item.producto.id);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          cancelarPeso();
                        }
                      }}
                      aria-label={`Peso exacto de ${item.producto.descripcion}`}
                      title="Escriba el peso y presione Enter"
                      autoComplete="off"
                    />
                  ) : (
                    <button
                      type="button"
                      className="item-cant-valor"
                      onClick={() => abrirEditorPeso(item)}
                      title="Clic para escribir el peso exacto"
                      aria-label={`Editar peso de ${item.producto.descripcion}`}
                    >
                      {item.cantidad.toFixed(3)}
                    </button>
                  )
                ) : (
                  <span>{item.cantidad.toFixed(0)}</span>
                )}
                <button onClick={() => cambiarCantidad(item.producto.id, item.producto.tipo_venta === 'peso' ? 0.1 : 1)}>+</button>
              </div>
              <div className="item-total">${(item.precio * item.cantidad).toFixed(2)}</div>
              <button className="item-quitar" onClick={() => quitar(item.producto.id)}><i className="bi bi-trash3"></i></button>
            </div>
          ))}
        </div>

        <div className="carrito-totales">
          <div className="total-row"><span>SUBTOTAL</span><span>$ {subtotal.toFixed(2)} / Bs. {usdAVes(subtotal).toFixed(2)}</span></div>
          <div className="total-row"><span>IVA ({moneda?.precios_incluyen_iva ? 'incluido' : 'agregado'})</span><span>$ {impuesto.toFixed(2)}</span></div>
          <div className="total-row grande"><span>TOTAL</span><span>$ {totalCobro.toFixed(2)}</span></div>
          <div className="total-row ves"><span>TOTAL A COBRAR</span><span>Bs. {totalVes.toFixed(2)}</span></div>
        </div>

        <div className="carrito-pago">
          <div className="pago-metodos">
            {METODOS_PAGO.map((m) => (
              <button
                key={m}
                className={`pago-btn ${metodoPago === m ? 'active' : ''} ${m === 'efectivo_tarjeta' ? 'pago-btn-ancho' : ''}`}
                onClick={() => {
                  setMetodoPago(m);
                  if (m === 'efectivo' || m === 'efectivo_tarjeta') {
                    setTimeout(() => recibidoRef.current?.focus(), 50);
                  }
                }}
              >
                <span>{ETIQUETAS_PAGO[m]}</span>
                {etiqueta(accionHotkeyPago(m)) && <kbd>{etiqueta(accionHotkeyPago(m))}</kbd>}
              </button>
            ))}
          </div>
          {metodoPago === 'efectivo' && (
            <div className="pago-efectivo">
              <label>
                <span>RECIBIDO EN USD</span>
                <input ref={recibidoRef} value={montoRecibido} onChange={(e) => setMontoRecibido(e.target.value)} placeholder="0.00" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); abrirCobro(); } }} />
              </label>
              <div className="vuelto">
                <span>VUELTO</span>
                <strong>$ {vueltoUsd.toFixed(2)} / Bs. {vueltoVes.toFixed(2)}</strong>
              </div>
            </div>
          )}

          {metodoPago === 'efectivo_tarjeta' && (
            <div className="pago-efectivo pago-mixto">
              <label>
                <span>EFECTIVO RECIBIDO</span>
                <input
                  ref={recibidoRef}
                  value={montoRecibido}
                  onChange={(e) => setMontoRecibido(e.target.value)}
                  placeholder="0.00"
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); abrirCobro(); } }}
                />
              </label>
              <div className="pago-mixto-resumen">
                <div className="pago-mixto-linea">
                  <span>EFECTIVO APLICADO</span>
                  <strong>$ {efectivoAplicado.toFixed(2)}</strong>
                </div>
                <div className="pago-mixto-linea destacada">
                  <span>RESTANTE POR TARJETA</span>
                  <strong>$ {restanteTarjeta.toFixed(2)} / Bs. {usdAVes(restanteTarjeta).toFixed(2)}</strong>
                </div>
                {vueltoMixto > 0 && (
                  <div className="pago-mixto-linea">
                    <span>VUELTO</span>
                    <strong>$ {vueltoMixto.toFixed(2)} / Bs. {usdAVes(vueltoMixto).toFixed(2)}</strong>
                  </div>
                )}
                {restanteTarjeta <= 0 && efectivoAplicado > 0 && (
                  <div className="pago-mixto-nota">El efectivo cubre el total; no se cobrará tarjeta.</div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="carrito-acciones">
          <button className="btn-cobrar" onClick={abrirCobro} disabled={procesando || carrito.length === 0}>
            <span>{procesando ? 'PROCESANDO...' : 'COBRAR'}</span>
            {etiqueta('cobrar') && <kbd>{etiqueta('cobrar')}</kbd>}
          </button>
          {ticketUrl && (
            <button className="btn-ticket" onClick={imprimirTicket}>
              <i className="bi bi-printer"></i> IMPRIMIR TICKET
              {etiqueta('imprimir_ticket') && <kbd>{etiqueta('imprimir_ticket')}</kbd>}
            </button>
          )}
        </div>
      </div>

      <Modal open={modalCliente} title="Datos del cliente" onClose={cerrarModal} width={520}>
        <div className="cobro-total">
          <div><span>TOTAL USD</span><strong>$ {totalCobro.toFixed(2)}</strong></div>
          <div><span>TOTAL A COBRAR</span><strong>Bs. {totalVes.toFixed(2)}</strong></div>
        </div>

        {metodoPago === 'efectivo_tarjeta' && (
          <div className="cobro-pago-detalle">
            <span>Efectivo <strong>$ {efectivoAplicado.toFixed(2)}</strong></span>
            <span>Tarjeta <strong>$ {restanteTarjeta.toFixed(2)}</strong></span>
            {vueltoMixto > 0 && <span>Vuelto <strong>$ {vueltoMixto.toFixed(2)}</strong></span>}
          </div>
        )}

        <label className="field">
          <span>Cedula del cliente *</span>
          <div className="cedula-buscar">
            <input
              ref={cedulaRef}
              value={cedula}
              onChange={(e) => cambiarCedula(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (clienteEncontrado) {
                    void ejecutarVenta(clienteEncontrado.id);
                  } else if (buscado) {
                    nombreRef.current?.focus();
                  } else {
                    void buscarCliente();
                  }
                }
              }}
              placeholder="V-12345678"
              inputMode="text"
              autoComplete="off"
            />
            <button type="button" className="btn" onClick={() => void buscarCliente()} disabled={buscando || procesando}>
              {buscando ? 'BUSCANDO...' : 'BUSCAR'}
            </button>
          </div>
          <span className="hint">Si el cliente ya existe, se cargan sus datos automaticamente.</span>
        </label>

        {buscado && clienteEncontrado && (
          <div className="cliente-encontrado">
            <i className="bi bi-person-check"></i>
            <div>
              <strong>{clienteEncontrado.nombre} {clienteEncontrado.apellido}</strong>
              <span>{clienteEncontrado.cedula}{clienteEncontrado.telefono ? ` · ${clienteEncontrado.telefono}` : ''}</span>
            </div>
          </div>
        )}

        {buscado && !clienteEncontrado && (
          <div className="cliente-nuevo">
            <p><i className="bi bi-person-plus"></i> Cliente nuevo: complete nombre y apellido.</p>
            <div className="form-grid">
              <label className="field">
                <span>Nombre *</span>
                <input
                  ref={nombreRef}
                  value={clienteNuevo.nombre}
                  onChange={(e) => setClienteNuevo({ ...clienteNuevo, nombre: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void registrarYCobrar();
                    }
                  }}
                  placeholder="Nombre"
                  autoComplete="off"
                />
              </label>
              <label className="field">
                <span>Apellido *</span>
                <input
                  ref={apellidoRef}
                  value={clienteNuevo.apellido}
                  onChange={(e) => setClienteNuevo({ ...clienteNuevo, apellido: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void registrarYCobrar();
                    }
                  }}
                  placeholder="Apellido"
                  autoComplete="off"
                />
              </label>
              <label className="field">
                <span>Telefono</span>
                <input
                  value={clienteNuevo.telefono}
                  onChange={(e) => setClienteNuevo({ ...clienteNuevo, telefono: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void registrarYCobrar();
                    }
                  }}
                  placeholder="Opcional"
                  autoComplete="off"
                />
              </label>
            </div>
          </div>
        )}

        {errorCliente && <div className="alerta danger">{errorCliente}</div>}

        <div className="modal-acciones">
          <button type="button" className="btn" onClick={cerrarModal} disabled={procesando}>
            CANCELAR
          </button>
          {clienteEncontrado && (
            <button
              ref={cobrarRef}
              type="button"
              className="btn primary"
              onClick={() => void ejecutarVenta(clienteEncontrado.id)}
              disabled={procesando || carrito.length === 0}
            >
              {procesando ? 'PROCESANDO...' : 'COBRAR'}
            </button>
          )}
          {buscado && !clienteEncontrado && (
            <button
              type="button"
              className="btn primary"
              onClick={() => void registrarYCobrar()}
              disabled={procesando || carrito.length === 0}
            >
              {procesando ? 'PROCESANDO...' : 'REGISTRAR Y COBRAR'}
            </button>
          )}
        </div>
      </Modal>

      <Modal
        open={modalImprimir}
        title="Factura registrada"
        onClose={cerrarPromptImpresion}
        width={460}
      >
        <div className="print-confirm">
          <div className="print-confirm-icon">
            <i className="bi bi-printer"></i>
          </div>
          <h3>¿Quieres imprimir factura?</h3>
          {ultimaVenta && (
            <p>
              Factura <strong>#{ultimaVenta.facturaId}</strong> registrada correctamente.
            </p>
          )}
          {ultimaVenta && (
            <div className="print-confirm-total">
              <span>REF {ultimaVenta.totalUsd.toFixed(2)}</span>
              <span>Bs. {ultimaVenta.totalVes.toFixed(2)}</span>
            </div>
          )}
          <div className="print-confirm-hints">
            <span><kbd>Enter</kbd> Sí, imprimir</span>
            <span><kbd>Esc</kbd> Salir sin imprimir</span>
          </div>
          <div className="modal-acciones">
            <button type="button" className="btn" onClick={cerrarPromptImpresion}>
              NO, SALIR <kbd>Esc</kbd>
            </button>
            <button type="button" className="btn primary" onClick={imprimirYCerrar} autoFocus>
              IMPRIMIR <kbd>Enter</kbd>
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={modalAyuda}
        title="Atajos de teclado"
        onClose={() => setModalAyuda(false)}
        width={520}
      >
        <p className="hint">
          Atajos activos en el punto de venta. Puede cambiarlos desde el módulo Hotkeys.
        </p>
        <div className="ayuda-lista">
          {hotkeys
            .filter((h) => h.activo)
            .map((h) => (
              <div className="ayuda-row" key={h.accion}>
                <span>{h.descripcion}</span>
                <kbd>{formatearTecla(h.tecla)}</kbd>
              </div>
            ))}
          <div className="ayuda-separador">TECLAS FIJAS</div>
          <div className="ayuda-row">
            <span>Confirmar codigo escaneado</span>
            <kbd>Enter</kbd>
          </div>
          <div className="ayuda-row">
            <span>Aceptar / imprimir factura</span>
            <kbd>Enter</kbd>
          </div>
          <div className="ayuda-row">
            <span>Cerrar ventana / salir sin imprimir</span>
            <kbd>Esc</kbd>
          </div>
        </div>
        <div className="modal-acciones">
          <button type="button" className="btn primary" onClick={() => setModalAyuda(false)} autoFocus>
            ENTENDIDO
          </button>
        </div>
      </Modal>
    </div>
  );
}
