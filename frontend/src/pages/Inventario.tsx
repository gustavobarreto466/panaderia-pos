import { useEffect, useState } from 'react';
import api from '../services/api';
import { useMoneda } from '../context/MonedaContext';
import { useAuth } from '../context/AuthContext';
import { Modal, Badge } from '../components/Modal';

interface FilaInv {
  producto_id: number;
  codigo: string;
  codigo_barras: string | null;
  descripcion: string;
  tipo_venta: 'unidad' | 'peso';
  unidad_medida: string;
  categoria: string | null;
  marca: string | null;
  proveedor: string | null;
  precio_costo_usd: number;
  precio_venta_usd: number;
  iva_pct: number;
  items_existentes: number;
  stock_minimo: number;
  valor_costo_usd: number;
  valor_venta_usd: number;
  stock_bajo: number;
  controla_stock: number;
}

export default function Inventario() {
  const { moneda, usdAVes } = useMoneda();
  const { usuario } = useAuth();
  const [filas, setFilas] = useState<FilaInv[]>([]);
  const [resumen, setResumen] = useState<any>(null);
  const [q, setQ] = useState('');
  const [soloBajo, setSoloBajo] = useState(false);
  const [incluirSinControl, setIncluirSinControl] = useState(false);
  const [modal, setModal] = useState(false);
  const [producto, setProducto] = useState<FilaInv | null>(null);
  const [mov, setMov] = useState({ tipo: 'entrada', cantidad: '', costo: '', nota: '' });
  const [error, setError] = useState('');
  const [historial, setHistorial] = useState(false);
  const [movimientos, setMovimientos] = useState<any[]>([]);

  const puedeMover = usuario?.rol === 'admin' || usuario?.rol === 'supervisor' || usuario?.rol === 'cajero';

  useEffect(() => { cargar(); }, [q, soloBajo, incluirSinControl]);

  async function cargar() {
    const [r, res] = await Promise.all([
      api.get('/inventario', {
        params: {
          q: q || undefined,
          solo_stock_bajo: soloBajo ? 1 : 0,
          incluir_sin_control: incluirSinControl ? 1 : 0,
          limite: 1000,
        },
      }),
      api.get('/inventario/resumen'),
    ]);
    setFilas(r.data?.data || []);
    setResumen(res.data?.data);
  }

  function abrirMovimiento(fila: FilaInv, tipo = 'entrada') {
    setProducto(fila);
    setMov({ tipo, cantidad: '', costo: String(fila.precio_costo_usd), nota: '' });
    setError('');
    setModal(true);
  }

  async function guardarMovimiento() {
    if (!producto) return;
    setError('');
    try {
      await api.post('/inventario/movimientos', {
        producto_id: producto.producto_id,
        tipo: mov.tipo,
        cantidad: Number(mov.cantidad),
        costo_unitario_usd: Number(mov.costo) || producto.precio_costo_usd,
        nota: mov.nota || null,
      });
      setModal(false);
      await cargar();
    } catch (e: any) {
      setError(e.response?.data?.error?.mensaje || 'Error al registrar el movimiento');
    }
  }

  async function verHistorial() {
    const r = await api.get('/inventario/movimientos', { params: { limite: 200 } });
    setMovimientos(r.data?.data || []);
    setHistorial(true);
  }

  const alertas = filas.filter((f) => f.stock_bajo === 1);

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Inventario</h1>
          <p>Existencias en tiempo real • {filas.length} productos • Moneda base USD</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" onClick={verHistorial}><i className="bi bi-clock-history"></i> MOVIMIENTOS</button>
          <button className="btn primary" onClick={() => { setQ(''); setSoloBajo(true); }}>
            <i className="bi bi-exclamation-triangle"></i> VER ALERTAS ({alertas.length})
          </button>
        </div>
      </header>

      <div className="grid-cards">
        <div className="mini-card">
          <div className="label">PRODUCTOS ACTIVOS</div>
          <div className="value">{resumen?.productos ?? 0}</div>
        </div>
        <div className="mini-card">
          <div className="label">UNIDADES EN EXISTENCIA</div>
          <div className="value">{resumen?.unidades ?? 0}</div>
        </div>
        <div className="mini-card">
          <div className="label">VALOR A COSTO (USD)</div>
          <div className="value">${resumen?.valor_costo_usd?.toFixed(2) ?? '0.00'}</div>
          <div className="label" style={{ marginTop: 6 }}>Bs. {usdAVes(resumen?.valor_costo_usd || 0).toFixed(2)}</div>
        </div>
        <div className="mini-card">
          <div className="label">VALOR A VENTA (USD)</div>
          <div className="value">${resumen?.valor_venta_usd?.toFixed(2) ?? '0.00'}</div>
          <div className="label" style={{ marginTop: 6 }}>Margen: ${resumen?.margen_potencial_usd?.toFixed(2) ?? '0.00'}</div>
        </div>
      </div>

      <div className="card">
        <div className="toolbar" style={{ padding: '16px 22px' }}>
          <input className="grow" placeholder="Buscar por codigo, codigo de barras, descripcion, marca o proveedor..." value={q} onChange={(e) => setQ(e.target.value)} />
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text-sub)' }}>
            <input type="checkbox" checked={soloBajo} onChange={(e) => setSoloBajo(e.target.checked)} />
            Solo stock bajo
          </label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--text-sub)' }}>
            <input type="checkbox" checked={incluirSinControl} onChange={(e) => setIncluirSinControl(e.target.checked)} />
            Incluir sin control
          </label>
        </div>

        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>CODIGO / BARRAS</th>
                <th>DESCRIPCION</th>
                <th>MARCA</th>
                <th>PROVEEDOR</th>
                <th className="num-col">COSTO USD</th>
                <th className="num-col">VENTA USD</th>
                <th className="num-col">VENTA VES</th>
                <th className="center-col">% IVA</th>
                <th className="num-col">EXISTENCIAS</th>
                <th className="num-col">MINIMO</th>
                <th className="num-col">VALOR USD</th>
                <th className="center-col">ESTADO</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.producto_id} className={f.stock_bajo ? 'selected' : ''}>
                  <td>
                    <div>{f.codigo}</div>
                    {f.codigo_barras && (
                      <div className="hint" style={{ display: 'flex', gap: 4, alignItems: 'center' }} title="Codigo de barras">
                        <i className="bi bi-upc-scan"></i> {f.codigo_barras}
                      </div>
                    )}
                  </td>
                  <td>{f.descripcion}</td>
                  <td>{f.marca || '-'}</td>
                  <td>{f.proveedor || '-'}</td>
                  <td className="num-col">${f.precio_costo_usd.toFixed(2)}</td>
                  <td className="num-col">${f.precio_venta_usd.toFixed(2)}</td>
                  <td className="num-col">Bs. {usdAVes(f.precio_venta_usd).toFixed(2)}</td>
                  <td className="center-col">{f.iva_pct}%</td>
                  <td className="num-col">
                    {f.controla_stock === 0
                      ? <span className="hint">Sin control</span>
                      : <><strong>{f.items_existentes}</strong> {f.unidad_medida}</>}
                  </td>
                  <td className="num-col">{f.controla_stock === 0 ? '-' : f.stock_minimo}</td>
                  <td className="num-col">{f.controla_stock === 0 ? '-' : `$${f.valor_costo_usd.toFixed(2)}`}</td>
                  <td className="center-col">
                    {f.controla_stock === 0
                      ? <Badge tipo="info">SIN CONTROL</Badge>
                      : <Badge tipo={f.stock_bajo ? 'danger' : 'ok'}>{f.stock_bajo ? 'STOCK BAJO' : 'OK'}</Badge>}
                  </td>
                  <td>
                    {puedeMover && f.controla_stock !== 0 && (
                      <div className="acciones">
                        <button className="icon-btn" title="Entrada" onClick={() => abrirMovimiento(f, 'entrada')}><i className="bi bi-box-arrow-in-down"></i></button>
                        <button className="icon-btn danger" title="Salida / merma" onClick={() => abrirMovimiento(f, 'salida')}><i className="bi bi-box-arrow-up"></i></button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
              {filas.length === 0 && <tr><td colSpan={13} className="empty">Sin resultados</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="totales-barra">
          <span>Tasa: <strong>1 USD = {moneda?.tasa} {moneda?.simbolo_cobro}</strong></span>
          <span>Productos mostrados: <strong>{filas.length}</strong></span>
          <span>Alertas: <strong>{alertas.length}</strong></span>
        </div>
      </div>

      <Modal open={modal} title={`Movimiento de inventario - ${producto?.descripcion ?? ''}`} onClose={() => setModal(false)} width={560}>
        <div className="form-grid">
          <label className="field">
            <span>Tipo de movimiento</span>
            <select value={mov.tipo} onChange={(e) => setMov({ ...mov, tipo: e.target.value })}>
              <option value="entrada">Entrada (compra / produccion)</option>
              <option value="salida">Salida (merma / consumo)</option>
              <option value="ajuste">Ajuste (fijar stock)</option>
              <option value="devolucion">Devolucion</option>
            </select>
          </label>
          <label className="field">
            <span>Cantidad ({producto?.unidad_medida})</span>
            <input type="number" step="0.001" value={mov.cantidad} onChange={(e) => setMov({ ...mov, cantidad: e.target.value })} />
            <span className="hint">Stock actual: {producto?.items_existentes} {producto?.unidad_medida}</span>
          </label>
          <label className="field">
            <span>Costo unitario USD</span>
            <input type="number" step="0.0001" value={mov.costo} onChange={(e) => setMov({ ...mov, costo: e.target.value })} />
          </label>
          <label className="field">
            <span>Nota / referencia</span>
            <input value={mov.nota} onChange={(e) => setMov({ ...mov, nota: e.target.value })} placeholder="Factura, lote, motivo..." />
          </label>
        </div>
        {error && <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
          <button className="btn" onClick={() => setModal(false)}>Cancelar</button>
          <button className="btn primary" onClick={guardarMovimiento}>Registrar</button>
        </div>
      </Modal>

      <Modal open={historial} title="Historial de movimientos" onClose={() => setHistorial(false)} width={900}>
        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>FECHA</th>
                <th>TIPO</th>
                <th>CODIGO</th>
                <th>PRODUCTO</th>
                <th className="num-col">CANTIDAD</th>
                <th className="num-col">STOCK</th>
                <th>USUARIO</th>
                <th>NOTA</th>
              </tr>
            </thead>
            <tbody>
              {movimientos.map((m) => (
                <tr key={m.id}>
                  <td>{m.creado_en?.slice(0, 16).replace('T', ' ')}</td>
                  <td><Badge tipo={m.tipo === 'entrada' || m.tipo === 'devolucion' ? 'ok' : m.tipo === 'venta' ? 'info' : 'warn'}>{m.tipo.toUpperCase()}</Badge></td>
                  <td>{m.codigo}</td>
                  <td>{m.descripcion}</td>
                  <td className="num-col">{m.cantidad}</td>
                  <td className="num-col">{m.stock_resultante}</td>
                  <td>{m.usuario_nombre || '-'}</td>
                  <td>{m.nota || m.referencia || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
    </div>
  );
}
