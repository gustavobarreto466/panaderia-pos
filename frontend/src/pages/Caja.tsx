import { useEffect, useState } from 'react';
import api from '../services/api';
import { useMoneda } from '../context/MonedaContext';
import { Badge } from '../components/Modal';

export default function Caja() {
  const { moneda, usdAVes } = useMoneda();
  const [estado, setEstado] = useState<any>(null);
  const [historial, setHistorial] = useState<any[]>([]);
  const [montoInicial, setMontoInicial] = useState('0');
  const [efectivoContado, setEfectivoContado] = useState('');
  const [notas, setNotas] = useState('');
  const [error, setError] = useState('');
  const [procesando, setProcesando] = useState(false);

  useEffect(() => { cargar(); }, []);

  async function cargar() {
    const [e, h] = await Promise.all([
      api.get('/caja/estado'),
      api.get('/caja/historial'),
    ]);
    setEstado(e.data?.data);
    setHistorial(h.data?.data || []);
  }

  async function abrir() {
    setError('');
    setProcesando(true);
    try {
      await api.post('/caja/abrir', { monto_inicial_usd: Number(montoInicial) || 0 });
      await cargar();
    } catch (e: any) {
      setError(e.response?.data?.error?.mensaje || 'No se pudo abrir la caja');
    } finally {
      setProcesando(false);
    }
  }

  async function cerrar() {
    setError('');
    setProcesando(true);
    try {
      await api.post(`/caja/${estado.caja.id}/cerrar`, {
        efectivo_contado_usd: Number(efectivoContado) || 0,
        notas: notas || null,
      });
      setEfectivoContado('');
      setNotas('');
      await cargar();
    } catch (e: any) {
      setError(e.response?.data?.error?.mensaje || 'No se pudo cerrar la caja');
    } finally {
      setProcesando(false);
    }
  }

  const r = estado?.resumen;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Control de Caja</h1>
          <p>Apertura, cierre y arqueo del turno</p>
        </div>
        <Badge tipo={estado?.abierta ? 'ok' : 'warn'}>{estado?.abierta ? 'CAJA ABIERTA' : 'CAJA CERRADA'}</Badge>
      </header>

      {error && <div style={{ padding: 14, borderRadius: 12, background: 'var(--danger-soft)', color: 'var(--danger-text)' }}>{error}</div>}

      {!estado?.abierta ? (
        <div className="card" style={{ padding: 24, maxWidth: 520 }}>
          <h2 style={{ marginTop: 0 }}>Apertura de caja</h2>
          <p style={{ color: 'var(--text-sub)' }}>Indique el fondo en efectivo con el que inicia el turno (USD).</p>
          <div className="form-grid">
            <label className="field full">
              <span>Monto inicial USD</span>
              <input type="number" step="0.01" value={montoInicial} onChange={(e) => setMontoInicial(e.target.value)} />
              <span className="hint">Equivale a Bs. {usdAVes(Number(montoInicial) || 0).toFixed(2)}</span>
            </label>
          </div>
          <button className="btn primary" style={{ marginTop: 20 }} onClick={abrir} disabled={procesando}>
            ABRIR CAJA
          </button>
        </div>
      ) : (
        <>
          <div className="grid-cards">
            <div className="mini-card"><div className="label">VENTAS DEL TURNO</div><div className="value">{r?.ventas ?? 0}</div></div>
            <div className="mini-card"><div className="label">TOTAL USD</div><div className="value">$ {r?.total_ventas_usd?.toFixed(2)}</div></div>
            <div className="mini-card"><div className="label">TOTAL VES</div><div className="value">Bs. {r?.total_ventas_ves?.toFixed(2)}</div></div>
            <div className="mini-card"><div className="label">EFECTIVO ESPERADO</div><div className="value">$ {r?.esperado_efectivo_usd?.toFixed(2)}</div></div>
          </div>

          <div className="grid two">
            <div className="card">
              <div className="card-header"><h2>DESGLOSE POR FORMA DE PAGO</h2></div>
              <table className="table compact">
                <thead><tr><th>METODO</th><th className="num-col">USD</th><th className="num-col">VES</th></tr></thead>
                <tbody>
                  {Object.entries(r?.por_metodo || {}).map(([metodo, v]: any) => (
                    <tr key={metodo}>
                      <td>{metodo.toUpperCase()}</td>
                      <td className="num-col">$ {v.usd.toFixed(2)}</td>
                      <td className="num-col">Bs. {v.ves.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="card" style={{ padding: 22 }}>
              <h2 style={{ marginTop: 0 }}>Cierre de caja</h2>
              <div className="form-grid">
                <label className="field full">
                  <span>Efectivo contado (USD)</span>
                  <input type="number" step="0.01" value={efectivoContado} onChange={(e) => setEfectivoContado(e.target.value)} placeholder={String(r?.esperado_efectivo_usd ?? 0)} />
                  <span className="hint">Esperado: $ {r?.esperado_efectivo_usd?.toFixed(2)} ({moneda?.simbolo_cobro} {r?.esperado_efectivo_ves?.toFixed(2)})</span>
                </label>
                <label className="field full">
                  <span>Notas</span>
                  <textarea rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} />
                </label>
              </div>
              {efectivoContado !== '' && (
                <div style={{ marginTop: 16, fontSize: 15 }}>
                  Diferencia: <strong style={{ color: Number(efectivoContado) - (r?.esperado_efectivo_usd || 0) < 0 ? 'var(--danger-text)' : 'var(--success-text)' }}>
                    $ {(Number(efectivoContado) - (r?.esperado_efectivo_usd || 0)).toFixed(2)}
                  </strong>
                </div>
              )}
              <button className="btn primary" style={{ marginTop: 18 }} onClick={cerrar} disabled={procesando}>
                CERRAR CAJA
              </button>
            </div>
          </div>
        </>
      )}

      <div className="card">
        <div className="card-header"><h2>HISTORIAL DE TURNOS</h2></div>
        <div className="table-wrap">
          <table className="table compact">
            <thead>
              <tr>
                <th>#</th><th>APERTURA</th><th>CIERRE</th><th>CAJERO</th>
                <th className="num-col">INICIAL USD</th><th className="num-col">VENTAS</th>
                <th className="num-col">ESPERADO</th><th className="num-col">DIFERENCIA</th><th>ESTADO</th>
              </tr>
            </thead>
            <tbody>
              {historial.map((c) => (
                <tr key={c.id}>
                  <td>{c.id}</td>
                  <td>{c.fecha_apertura?.slice(0, 16).replace('T', ' ')}</td>
                  <td>{c.fecha_cierre?.slice(0, 16).replace('T', ' ') || '-'}</td>
                  <td>{c.usuario_nombre}</td>
                  <td className="num-col">$ {c.monto_inicial_usd.toFixed(2)}</td>
                  <td className="num-col">{c.ventas}</td>
                  <td className="num-col">$ {c.esperado_efectivo_usd.toFixed(2)}</td>
                  <td className="num-col">$ {c.diferencia_usd.toFixed(2)}</td>
                  <td><Badge tipo={c.estado === 'abierta' ? 'ok' : 'info'}>{c.estado.toUpperCase()}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
