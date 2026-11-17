import { useEffect, useMemo, useState } from 'react';
import api from '../services/api';
import { useMoneda } from '../context/MonedaContext';
import { useAuth } from '../context/AuthContext';
import { Modal, Badge } from '../components/Modal';

interface Producto {
  id: number;
  codigo: string;
  codigo_barras: string | null;
  descripcion: string;
  categoria_id: number | null;
  marca_id: number | null;
  proveedor_id: number | null;
  tipo_venta: 'unidad' | 'peso';
  unidad_medida: string;
  precio_costo_usd: number;
  precio_venta_usd: number;
  iva_pct: number;
  stock_actual: number;
  stock_minimo: number;
  controla_stock?: number;
  acceso_rapido: number;
  activo: number;
  categoria_nombre?: string;
  marca_nombre?: string;
  proveedor_nombre?: string;
}

const vacio = {
  codigo: '',
  codigo_barras: '',
  descripcion: '',
  categoria_id: '',
  marca_id: '',
  proveedor_id: '',
  tipo_venta: 'unidad',
  unidad_medida: 'UND',
  precio_costo_usd: '',
  precio_venta_usd: '',
  iva_pct: '16',
  stock_minimo: '0',
  acceso_rapido: 0,
};

export default function Productos() {
  const { usuario } = useAuth();
  const { moneda, usdAVes } = useMoneda();
  const [productos, setProductos] = useState<Producto[]>([]);
  const [categorias, setCategorias] = useState<any[]>([]);
  const [marcas, setMarcas] = useState<any[]>([]);
  const [proveedores, setProveedores] = useState<any[]>([]);
  const [q, setQ] = useState('');
  const [editando, setEditando] = useState<Producto | null>(null);
  const [form, setForm] = useState<any>(vacio);
  const [modal, setModal] = useState(false);
  const [error, setError] = useState('');
  const [verInactivos, setVerInactivos] = useState(false);
  const [agregandoMarca, setAgregandoMarca] = useState(false);
  const [nuevaMarca, setNuevaMarca] = useState('');
  const [guardandoMarca, setGuardandoMarca] = useState(false);
  const [errorMarca, setErrorMarca] = useState('');
  const [agregandoProveedor, setAgregandoProveedor] = useState(false);
  const [nuevoProveedor, setNuevoProveedor] = useState('');
  const [guardandoProveedor, setGuardandoProveedor] = useState(false);
  const [errorProveedor, setErrorProveedor] = useState('');

  const puedeEditar = usuario?.rol === 'admin' || usuario?.rol === 'supervisor';

  const categoriaSeleccionada = categorias.find(
    (c) => String(c.id) === String(form.categoria_id)
  );
  const sinControlStock = Number(categoriaSeleccionada?.controla_stock ?? 1) === 0;

  useEffect(() => {
    cargar();
    api.get('/catalogos/categorias').then((r) => setCategorias(r.data?.data || []));
    api.get('/catalogos/marcas').then((r) => setMarcas(r.data?.data || []));
    api.get('/catalogos/proveedores').then((r) => setProveedores(r.data?.data || []));
  }, []);

  async function cargar() {
    const r = await api.get('/catalogos/productos', { params: { limite: 1000 } });
    setProductos(r.data?.data || []);
  }

  const filtrados = useMemo(() => {
    const s = q.toLowerCase();
    return productos.filter((p) => {
      if (!verInactivos && !p.activo) return false;
      if (!s) return true;
      return (
        p.codigo.toLowerCase().includes(s) ||
        Boolean(p.codigo_barras?.toLowerCase().includes(s)) ||
        p.descripcion.toLowerCase().includes(s)
      );
    });
  }, [productos, q, verInactivos]);

  function abrirNuevo() {
    setEditando(null);
    setForm({ ...vacio });
    setError('');
    reiniciarCatalogosNuevos();
    setModal(true);
  }

  function abrirEditar(p: Producto) {
    setEditando(p);
    setForm({
      codigo: p.codigo,
      codigo_barras: p.codigo_barras ?? '',
      descripcion: p.descripcion,
      categoria_id: p.categoria_id ?? '',
      marca_id: p.marca_id ?? '',
      proveedor_id: p.proveedor_id ?? '',
      tipo_venta: p.tipo_venta,
      unidad_medida: p.unidad_medida,
      precio_costo_usd: String(p.precio_costo_usd),
      precio_venta_usd: String(p.precio_venta_usd),
      iva_pct: String(p.iva_pct),
      stock_minimo: String(p.stock_minimo),
      acceso_rapido: p.acceso_rapido,
    });
    setError('');
    reiniciarCatalogosNuevos();
    setModal(true);
  }

  function reiniciarCatalogosNuevos() {
    setAgregandoMarca(false);
    setNuevaMarca('');
    setErrorMarca('');
    setAgregandoProveedor(false);
    setNuevoProveedor('');
    setErrorProveedor('');
  }

  function cancelarNuevaMarca() {
    setAgregandoMarca(false);
    setNuevaMarca('');
    setErrorMarca('');
  }

  function cancelarNuevoProveedor() {
    setAgregandoProveedor(false);
    setNuevoProveedor('');
    setErrorProveedor('');
  }

  async function crearMarca() {
    const nombre = nuevaMarca.trim();
    if (nombre.length < 2) {
      setErrorMarca('Escriba al menos 2 caracteres');
      return;
    }
    // Si ya existe (sin importar mayusculas) se selecciona en vez de duplicar.
    const existente = marcas.find(
      (m) => String(m.nombre).trim().toLowerCase() === nombre.toLowerCase()
    );
    if (existente) {
      setForm((f: any) => ({ ...f, marca_id: existente.id }));
      cancelarNuevaMarca();
      return;
    }
    setGuardandoMarca(true);
    setErrorMarca('');
    try {
      const r = await api.post('/catalogos/marcas', { nombre });
      const creada = r.data?.data;
      const lista = await api.get('/catalogos/marcas');
      setMarcas(lista.data?.data || []);
      setForm((f: any) => ({ ...f, marca_id: creada?.id ?? '' }));
      cancelarNuevaMarca();
    } catch (e: any) {
      setErrorMarca(e.response?.data?.error?.mensaje || 'No se pudo agregar la marca');
    } finally {
      setGuardandoMarca(false);
    }
  }

  async function crearProveedor() {
    const nombre = nuevoProveedor.trim();
    if (nombre.length < 2) {
      setErrorProveedor('Escriba al menos 2 caracteres');
      return;
    }
    const existente = proveedores.find(
      (p) => String(p.nombre).trim().toLowerCase() === nombre.toLowerCase()
    );
    if (existente) {
      setForm((f: any) => ({ ...f, proveedor_id: existente.id }));
      cancelarNuevoProveedor();
      return;
    }
    setGuardandoProveedor(true);
    setErrorProveedor('');
    try {
      const r = await api.post('/catalogos/proveedores', { nombre });
      const creado = r.data?.data;
      const lista = await api.get('/catalogos/proveedores');
      setProveedores(lista.data?.data || []);
      setForm((f: any) => ({ ...f, proveedor_id: creado?.id ?? '' }));
      cancelarNuevoProveedor();
    } catch (e: any) {
      setErrorProveedor(e.response?.data?.error?.mensaje || 'No se pudo agregar el proveedor');
    } finally {
      setGuardandoProveedor(false);
    }
  }

  async function guardar() {
    setError('');
    const payload: any = {
      codigo: form.codigo || undefined,
      codigo_barras: form.codigo_barras || null,
      descripcion: form.descripcion,
      categoria_id: form.categoria_id ? Number(form.categoria_id) : null,
      marca_id: form.marca_id ? Number(form.marca_id) : null,
      proveedor_id: form.proveedor_id ? Number(form.proveedor_id) : null,
      tipo_venta: form.tipo_venta,
      unidad_medida: form.unidad_medida,
      precio_costo_usd: Number(form.precio_costo_usd) || 0,
      precio_venta_usd: Number(form.precio_venta_usd) || 0,
      iva_pct: Number(form.iva_pct) || 0,
      stock_minimo: sinControlStock ? 0 : Number(form.stock_minimo) || 0,
      acceso_rapido: form.acceso_rapido ? 1 : 0,
    };
    try {
      if (editando) await api.put(`/catalogos/productos/${editando.id}`, payload);
      else await api.post('/catalogos/productos', { ...payload, stock_actual: 0 });
      setModal(false);
      await cargar();
    } catch (e: any) {
      const det = e.response?.data?.error?.detalles;
      setError(det ? det.map((d: any) => `${d.campo}: ${d.mensaje}`).join(' | ') : e.response?.data?.error?.mensaje || 'Error al guardar');
    }
  }

  async function eliminar(p: Producto) {
    if (!confirm(`¿Eliminar/desactivar "${p.descripcion}"?`)) return;
    try {
      const r = await api.delete(`/catalogos/productos/${p.id}`);
      alert(r.data?.data?.mensaje || 'Producto eliminado');
      await cargar();
    } catch (e: any) {
      alert(e.response?.data?.error?.mensaje || 'No se pudo eliminar');
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Catalogo de Productos</h1>
          <p>Precios en USD (moneda base) • Se cobran en {moneda?.simbolo_cobro || 'Bs.'} a la tasa del dia</p>
        </div>
        {puedeEditar && (
          <button className="btn primary" onClick={abrirNuevo}>
            <i className="bi bi-plus-lg"></i> NUEVO PRODUCTO
          </button>
        )}
      </header>

      <div className="card">
        <div className="toolbar" style={{ padding: '16px 22px' }}>
          <input className="grow" placeholder="Buscar por codigo, codigo de barras o nombre..." value={q} onChange={(e) => setQ(e.target.value)} />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text-sub)' }}>
            <input type="checkbox" checked={verInactivos} onChange={(e) => setVerInactivos(e.target.checked)} />
            Ver inactivos
          </label>
        </div>

        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>CODIGO / BARRAS</th>
                <th>DESCRIPCION</th>
                <th>CATEGORIA</th>
                <th>COSTO USD</th>
                <th>VENTA USD</th>
                <th>VENTA VES</th>
                <th>IVA</th>
                <th>STOCK</th>
                <th>ESTADO</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div>{p.codigo}</div>
                    {p.codigo_barras && (
                      <div className="hint" style={{ display: 'flex', gap: 4, alignItems: 'center' }} title="Codigo de barras">
                        <i className="bi bi-upc-scan"></i> {p.codigo_barras}
                      </div>
                    )}
                  </td>
                  <td>
                    {p.descripcion}
                    {p.acceso_rapido === 1 && <span style={{ marginLeft: 8 }}><Badge tipo="warn">RAPIDO</Badge></span>}
                  </td>
                  <td>{p.categoria_nombre || '-'}</td>
                  <td className="num-col">${p.precio_costo_usd.toFixed(2)}</td>
                  <td className="num-col">${p.precio_venta_usd.toFixed(2)}</td>
                  <td className="num-col">Bs. {usdAVes(p.precio_venta_usd).toFixed(2)}</td>
                  <td className="center-col">{p.iva_pct}%</td>
                  <td className="num-col">
                    {p.controla_stock === 0
                      ? <span className="hint">Sin control</span>
                      : `${p.stock_actual} ${p.unidad_medida}`}
                  </td>
                  <td><Badge tipo={p.activo ? 'ok' : 'danger'}>{p.activo ? 'ACTIVO' : 'INACTIVO'}</Badge></td>
                  <td>
                    {puedeEditar && (
                      <div className="acciones">
                        <button className="icon-btn" onClick={() => abrirEditar(p)} title="Editar"><i className="bi bi-pencil"></i></button>
                        {usuario?.rol === 'admin' && (
                          <button className="icon-btn danger" onClick={() => eliminar(p)} title="Eliminar"><i className="bi bi-trash3"></i></button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr><td colSpan={10} className="empty">No hay productos para mostrar</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="totales-barra">
          <span>Productos: <strong>{filtrados.length}</strong></span>
          <span>Tasa aplicada: <strong>1 USD = {moneda?.tasa} Bs.</strong></span>
        </div>
      </div>

      <Modal open={modal} title={editando ? 'Editar producto' : 'Nuevo producto'} onClose={() => setModal(false)} width={760}>
        <div className="form-grid">
          <label className="field">
            <span>Codigo (opcional)</span>
            <input value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} placeholder="Se genera automatico" />
          </label>
          <label className="field">
            <span>Codigo de barras (opcional)</span>
            <input
              value={form.codigo_barras}
              onChange={(e) => setForm({ ...form, codigo_barras: e.target.value })}
              onFocus={(e) => e.currentTarget.select()}
              placeholder="Escanee o escriba el codigo"
              autoComplete="off"
            />
            <span className="hint">Con este codigo el producto se agrega automaticamente al escanearlo en el POS.</span>
          </label>
          <label className="field full">
            <span>Descripcion *</span>
            <input value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} />
          </label>

          <label className="field">
            <span>Categoria</span>
            <select value={form.categoria_id} onChange={(e) => setForm({ ...form, categoria_id: e.target.value })}>
              <option value="">Sin categoria</option>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
            </select>
            {sinControlStock && (
              <span className="hint">
                Esta categoria no controla inventario: el producto se puede vender aunque no haya existencias.
              </span>
            )}
          </label>
          <div className="field">
            <span>Marca</span>
            {agregandoMarca ? (
              <>
                <input
                  autoFocus
                  value={nuevaMarca}
                  onChange={(e) => setNuevaMarca(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void crearMarca();
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelarNuevaMarca();
                    }
                  }}
                  placeholder="Nombre de la nueva marca"
                  maxLength={80}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn primary small" onClick={() => void crearMarca()} disabled={guardandoMarca}>
                    {guardandoMarca ? 'GUARDANDO...' : 'AGREGAR MARCA'}
                  </button>
                  <button type="button" className="btn small" onClick={cancelarNuevaMarca} disabled={guardandoMarca}>
                    CANCELAR
                  </button>
                </div>
                {errorMarca && <span className="hint" style={{ color: 'var(--danger-text)' }}>{errorMarca}</span>}
                {!errorMarca && <span className="hint">Enter para guardar, Esc para cancelar.</span>}
              </>
            ) : (
              <select
                value={form.marca_id}
                onChange={(e) => {
                  if (e.target.value === '__nueva__') {
                    setAgregandoMarca(true);
                    setNuevaMarca('');
                    setErrorMarca('');
                    return;
                  }
                  setForm({ ...form, marca_id: e.target.value });
                }}
              >
                <option value="">Sin marca</option>
                {marcas.map((m) => <option key={m.id} value={m.id}>{m.nombre}</option>)}
                <option value="__nueva__">+ Agregar marca...</option>
              </select>
            )}
          </div>

          <div className="field">
            <span>Proveedor</span>
            {agregandoProveedor ? (
              <>
                <input
                  autoFocus
                  value={nuevoProveedor}
                  onChange={(e) => setNuevoProveedor(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void crearProveedor();
                    }
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      cancelarNuevoProveedor();
                    }
                  }}
                  placeholder="Nombre del nuevo proveedor"
                  maxLength={120}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn primary small" onClick={() => void crearProveedor()} disabled={guardandoProveedor}>
                    {guardandoProveedor ? 'GUARDANDO...' : 'AGREGAR PROVEEDOR'}
                  </button>
                  <button type="button" className="btn small" onClick={cancelarNuevoProveedor} disabled={guardandoProveedor}>
                    CANCELAR
                  </button>
                </div>
                {errorProveedor && <span className="hint" style={{ color: 'var(--danger-text)' }}>{errorProveedor}</span>}
                {!errorProveedor && <span className="hint">Enter para guardar, Esc para cancelar.</span>}
              </>
            ) : (
              <select
                value={form.proveedor_id}
                onChange={(e) => {
                  if (e.target.value === '__nueva__') {
                    setAgregandoProveedor(true);
                    setNuevoProveedor('');
                    setErrorProveedor('');
                    return;
                  }
                  setForm({ ...form, proveedor_id: e.target.value });
                }}
              >
                <option value="">Sin proveedor</option>
                {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                <option value="__nueva__">+ Agregar proveedor...</option>
              </select>
            )}
          </div>
          <label className="field">
            <span>Tipo de venta</span>
            <select
              value={form.tipo_venta}
              onChange={(e) => setForm({ ...form, tipo_venta: e.target.value, unidad_medida: e.target.value === 'peso' ? 'KG' : 'UND' })}
            >
              <option value="unidad">Por unidad (pieza)</option>
              <option value="peso">Por peso (kg)</option>
            </select>
          </label>

          <label className="field">
            <span>Precio costo (USD) *</span>
            <input type="number" step="0.0001" value={form.precio_costo_usd} onChange={(e) => setForm({ ...form, precio_costo_usd: e.target.value })} />
          </label>
          <label className="field">
            <span>Precio venta (USD) *</span>
            <input type="number" step="0.0001" value={form.precio_venta_usd} onChange={(e) => setForm({ ...form, precio_venta_usd: e.target.value })} />
            <span className="hint">Equivale a Bs. {usdAVes(Number(form.precio_venta_usd) || 0).toFixed(2)}</span>
          </label>

          <label className="field">
            <span>% IVA</span>
            <input type="number" step="0.01" value={form.iva_pct} onChange={(e) => setForm({ ...form, iva_pct: e.target.value })} />
          </label>
          {sinControlStock ? (
            <div className="field">
              <span>Stock minimo (alerta)</span>
              <div className="hint" style={{ paddingTop: 10 }}>
                No aplica: esta categoria no controla inventario.
              </div>
            </div>
          ) : (
            <label className="field">
              <span>Stock minimo (alerta)</span>
              <input type="number" step="0.001" value={form.stock_minimo} onChange={(e) => setForm({ ...form, stock_minimo: e.target.value })} />
            </label>
          )}

          <label className="field full" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              style={{ width: 18, height: 18 }}
              checked={!!form.acceso_rapido}
              onChange={(e) => setForm({ ...form, acceso_rapido: e.target.checked ? 1 : 0 })}
            />
            <span style={{ textTransform: 'none', letterSpacing: 0 }}>Mostrar como boton de acceso rapido en el POS</span>
          </label>
        </div>

        {error && <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>{error}</div>}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
          <button className="btn" onClick={() => setModal(false)}>Cancelar</button>
          <button className="btn primary" onClick={guardar}>{editando ? 'Guardar cambios' : 'Crear producto'}</button>
        </div>
      </Modal>
    </div>
  );
}
