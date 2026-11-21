import { useEffect, useState } from 'react';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Modal, Badge } from '../components/Modal';

export default function Ventas() {
  const { usuario } = useAuth();
  const [ventas, setVentas] = useState<any[]>([]);
  const [desde, setDesde] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 7); return d.toISOString().slice(0, 10);
  });
  const [hasta, setHasta] = useState(new Date().toISOString().slice(0, 10));
  const [q, setQ] = useState('');
  const [detalle, setDetalle] = useState<any>(null);
  const [modalDetalle, setModalDetalle] = useState(false);
  const [modalAnular, setModalAnular] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { cargar(); }, [desde, hasta]);

  async function cargar() {
    const r = await api.get('/ventas', { params: { desde: desde ? `${desde} 00:00:00` : undefined, hasta: hasta ? `${hasta} 23:59:59` : undefined, q: q || undefined, limite: 300 } });
    setVentas(r.data?.data || []);
  }

  async function verDetalle(id: number) {
    const r = await api.get(`/ventas/${id}`);
    setDetalle(r.data?.data);
    setModalDetalle(true);
  }

  async function anular() {
    if (!detalle) return;
    setError('');
    try {
      await api.post(`/ventas/${detalle.venta.id}/anular`, { motivo, pin_admin: pin });
      setModalAnular(false);
      setModalDetalle(false);
      setMotivo('');
      setPin('');
      await cargar();
    } catch (e: any) {
      setError(e.response?.data?.error?.mensaje || 'No se pudo anular');
    }
  }

  function ticket(id: number, ancho: '58' | '80' = '58') {
    const token = localStorage.getItem('panaderia_token') || '';
    window.open(
      `/api/ventas/${id}/ticket?ancho=${ancho}&token=${encodeURIComponent(token)}`,
      '_blank',
      'width=420,height=720'
    );
  }

  const totalUsd = ventas.filter((v) => v.estado === 'completada').reduce((a, v) => a + v.total_usd, 0);
  const facturaId = detalle?.venta
    ? Number(detalle.venta.factura_id ?? Math.max(Number(detalle.venta.id) - 1, 0))
    : null;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Historial de Ventas</h1>
          <p>Consulta, reimpresion de tickets y anulacion con clave de administrador</p>
        </div>
      </header>

      <div className="card">
        <div className="toolbar" style={{ padding: '16px 22px' }}>
          <label className="field" style={{ width: 160 }}>
            <span>Desde</span>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="field" style={{ width: 160 }}>
            <span>Hasta</span>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <input className="grow" placeholder="Buscar por ID (#0), numero, cliente o cedula..." value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && cargar()} />
          <button className="btn" onClick={cargar}><i className="bi bi-search"></i> BUSCAR</button>
        </div>

        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>ID</th>
                <th>NUMERO</th>
                <th>FECHA</th>
                <th>CLIENTE</th>
                <th>CAJERO</th>
                <th>PAGO</th>
                <th className="num-col">ITEMS</th>
                <th className="num-col">TOTAL REF</th>
                <th className="num-col">TOTAL VES</th>
                <th className="center-col">ESTADO</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ventas.map((v) => (
                <tr key={v.id}>
                  <td><strong>#{v.factura_id ?? Math.max(v.id - 1, 0)}</strong></td>
                  <td>{v.numero}</td>
                  <td>{(v.fecha_local ?? v.fecha)?.slice(0, 16).replace('T', ' ')}</td>
                  <td>{v.cliente}</td>
                  <td>{v.cajero || '-'}</td>
                  <td>{(v.metodos_pago || '').split(',').join(' + ')}</td>
                  <td className="num-col">{v.items}</td>
                  <td className="num-col">REF {v.total_usd.toFixed(2)}</td>
                  <td className="num-col">Bs. {v.total_ves.toFixed(2)}</td>
                  <td className="center-col"><Badge tipo={v.estado === 'anulada' ? 'danger' : 'ok'}>{v.estado.toUpperCase()}</Badge></td>
                  <td>
                    <div className="acciones">
                      <button className="icon-btn" title="Ver detalle" onClick={() => verDetalle(v.id)}><i className="bi bi-eye"></i></button>
                      <button className="icon-btn" title="Ticket 58mm" onClick={() => ticket(v.id, '58')}><i className="bi bi-printer"></i></button>
                    </div>
                  </td>
                </tr>
              ))}
              {ventas.length === 0 && <tr><td colSpan={11} className="empty">No hay ventas en el periodo</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="totales-barra">
          <span>Ventas mostradas: <strong>{ventas.length}</strong></span>
          <span>Total completadas: <strong>REF {totalUsd.toFixed(2)}</strong></span>
          <span>Tasa de cada venta queda guardada (snapshot)</span>
        </div>
      </div>

      <Modal open={modalDetalle} title={`Factura #${facturaId ?? ''} - ${detalle?.venta?.numero ?? ''}`} onClose={() => setModalDetalle(false)} width={820}>
        {detalle && (
          <>
            <div className="grid-cards" style={{ marginBottom: 18 }}>
              <div className="mini-card"><div className="label">FACTURA</div><div className="value">#{facturaId}</div></div>
              <div className="mini-card"><div className="label">ITEMS</div><div className="value">{detalle.detalle.length}</div></div>
              <div className="mini-card"><div className="label">TOTAL VALOR REF</div><div className="value">REF {detalle.venta.total_usd.toFixed(2)}</div></div>
              <div className="mini-card"><div className="label">TOTAL VES</div><div className="value">Bs. {detalle.venta.total_ves.toFixed(2)}</div></div>
              <div className="mini-card"><div className="label">TASA APLICADA</div><div className="value">{detalle.venta.tasa_cambio}</div></div>
              <div className="mini-card"><div className="label">ESTADO</div><div className="value">{detalle.venta.estado.toUpperCase()}</div></div>
            </div>

            <div className="table-wrap">
              <table className="table compact">
                <thead>
                  <tr>
                    <th>CODIGO</th><th>PRODUCTO</th><th className="num-col">CANT.</th><th className="num-col">P. UNIT REF</th>
                    <th className="num-col">IVA</th><th className="num-col">TOTAL REF</th><th className="num-col">TOTAL VES</th>
                  </tr>
                </thead>
                <tbody>
                  {detalle.detalle.map((d: any) => (
                    <tr key={d.id}>
                      <td>{d.codigo}</td>
                      <td>{d.descripcion}</td>
                      <td className="num-col">{d.cantidad} {d.tipo_venta === 'peso' ? 'kg' : 'und'}</td>
                      <td className="num-col">REF {d.precio_unitario_usd.toFixed(2)}</td>
                      <td className="num-col">{d.iva_pct}%</td>
                      <td className="num-col">REF {d.total_usd.toFixed(2)}</td>
                      <td className="num-col">Bs. {d.total_ves.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={{ marginTop: 16, color: 'var(--text-sub)' }}>
              Cliente: {detalle.venta.cliente} • Fecha: {detalle.venta.fecha_local ?? detalle.venta.fecha} • Cajero: {detalle.venta.usuario_id}
              {detalle.venta.estado === 'anulada' && (
                <div style={{ marginTop: 8, color: 'var(--danger-text)' }}>
                  Anulada: {detalle.venta.motivo_anulacion}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
              <button className="btn" onClick={() => ticket(detalle.venta.id, '58')}>Ticket 58mm</button>
              <button className="btn" onClick={() => ticket(detalle.venta.id, '80')}>Ticket 80mm</button>
              {usuario?.rol === 'admin' && detalle.venta.estado === 'completada' && (
                <button className="btn danger" onClick={() => { setModalAnular(true); setError(''); }}>
                  <i className="bi bi-x-circle"></i> ANULAR VENTA
                </button>
              )}
            </div>
          </>
        )}
      </Modal>

      <Modal open={modalAnular} title="Anular venta - requiere administrador" onClose={() => setModalAnular(false)} width={520}>
        <p style={{ color: 'var(--text-sub)', marginTop: 0 }}>
          Esta accion devuelve el stock al inventario y deja registro en la bitacora.
        </p>
        <div className="form-grid">
          <label className="field full">
            <span>Motivo de la anulacion *</span>
            <textarea rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej: cobro duplicado, error del cajero..." />
          </label>
          <label className="field full">
            <span>PIN de administrador *</span>
            <input type="password" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="****" />
          </label>
        </div>
        {error && <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
          <button className="btn" onClick={() => setModalAnular(false)}>Cancelar</button>
          <button className="btn danger" onClick={anular}>CONFIRMAR ANULACION</button>
        </div>
      </Modal>
    </div>
  );
}
