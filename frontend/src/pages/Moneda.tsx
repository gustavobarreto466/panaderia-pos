import { useEffect, useState } from 'react';
import api from '../services/api';
import { useMoneda } from '../context/MonedaContext';
import { useAuth } from '../context/AuthContext';
import { Modal, Badge } from '../components/Modal';

export default function Moneda() {
  const { moneda, refrescar } = useMoneda();
  const { usuario } = useAuth();
  const [tasas, setTasas] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [nueva, setNueva] = useState('');
  const [nota, setNota] = useState('');
  const [error, setError] = useState('');

  const puedeEditar = usuario?.rol === 'admin' || usuario?.rol === 'supervisor';

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    const r = await api.get('/moneda/tasas');
    setTasas(r.data?.data || []);
  }

  async function guardarTasa() {
    setError('');
    try {
      await api.post('/moneda/tasas', { usd_ves: Number(nueva), nota: nota || null });
      setModal(false);
      setNueva('');
      setNota('');
      await Promise.all([cargar(), refrescar()]);
    } catch (e: any) {
      setError(e.response?.data?.error?.mensaje || 'No se pudo guardar la tasa');
    }
  }

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Multimoneda</h1>
          <p>Base dual: USD como referencia de precios, VES como moneda de cobro</p>
        </div>
        {puedeEditar && (
          <button className="btn primary" onClick={() => { setModal(true); setError(''); }}>
            <i className="bi bi-plus-lg"></i> ACTUALIZAR TASA
          </button>
        )}
      </header>

      <div className="grid two">
        <div className="card" style={{ padding: 24 }}>
          <div className="label" style={{ color: 'var(--text-sub)', letterSpacing: '0.14em', fontSize: 11 }}>TASA VIGENTE</div>
          <div style={{ fontSize: 44, fontWeight: 700, margin: '10px 0' }}>
            1 USD = {moneda?.tasa?.toFixed(2)} <span style={{ fontSize: 22 }}>{moneda?.simbolo_cobro}</span>
          </div>
          <div style={{ color: 'var(--text-sub)' }}>
            Fecha: {moneda?.fecha} • Variacion: {moneda?.variacion_pct ?? 0}%
          </div>
          <div style={{ marginTop: 20, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Badge tipo="info">BASE: {moneda?.base}</Badge>
            <Badge tipo="ok">COBRO: {moneda?.cobro}</Badge>
            <Badge tipo={moneda?.precios_incluyen_iva ? 'ok' : 'warn'}>
              {moneda?.precios_incluyen_iva ? 'PRECIOS INCLUYEN IVA' : 'PRECIOS SIN IVA'}
            </Badge>
          </div>
        </div>

        <div className="card" style={{ padding: 24 }}>
          <h2 style={{ marginTop: 0 }}>Como funciona la base dual</h2>
          <ul style={{ color: 'var(--text-sub)', lineHeight: 1.9, paddingLeft: 18 }}>
            <li>Los precios del catalogo (costo y venta) se guardan en <strong>USD</strong>.</li>
            <li>El POS cobra en <strong>VES</strong> multiplicando por la tasa del dia.</li>
            <li>Cada venta guarda la tasa usada (<em>snapshot</em>), asi los reportes historicos no cambian.</li>
            <li>El pago puede mezclar efectivo en Bs., USD, tarjeta o pago movil.</li>
            <li>Si la tasa cambia, solo se actualiza la tasa vigente; el catalogo no se toca.</li>
          </ul>
        </div>
      </div>

      <div className="card">
        <div className="card-header"><h2>HISTORIAL DE TASAS</h2></div>
        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr><th>FECHA</th><th className="num-col">1 USD = VES</th><th className="num-col">COMPRA</th><th className="num-col">VENTA</th><th>FUENTE</th><th>NOTA</th></tr>
            </thead>
            <tbody>
              {tasas.map((t) => (
                <tr key={t.id}>
                  <td>{t.fecha}</td>
                  <td className="num-col"><strong>{t.usd_ves.toFixed(2)}</strong></td>
                  <td className="num-col">{t.compra ?? '-'}</td>
                  <td className="num-col">{t.venta ?? '-'}</td>
                  <td>{t.fuente}</td>
                  <td>{t.nota || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={modal} title="Actualizar tasa de cambio" onClose={() => setModal(false)} width={480}>
        <div className="form-grid">
          <label className="field full">
            <span>1 USD equivale a (VES) *</span>
            <input type="number" step="0.01" value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder={String(moneda?.tasa ?? '')} />
          </label>
          <label className="field full">
            <span>Nota / fuente</span>
            <input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="BCV, tasa paralelo, etc." />
          </label>
        </div>
        {error && <div style={{ marginTop: 16, padding: 12, borderRadius: 10, background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 22 }}>
          <button className="btn" onClick={() => setModal(false)}>Cancelar</button>
          <button className="btn primary" onClick={guardarTasa}>Guardar tasa</button>
        </div>
      </Modal>
    </div>
  );
}
