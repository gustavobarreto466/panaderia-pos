import { useEffect, useState } from 'react';
import api from '../services/api';
import { useMoneda } from '../context/MonedaContext';

export default function Reportes() {
  const { moneda } = useMoneda();
  const [desde, setDesde] = useState(() => {
    const d = new Date(); d.setDate(d.getDate() - 30); return d.toISOString().slice(0, 10);
  });
  const [hasta, setHasta] = useState(new Date().toISOString().slice(0, 10));
  const [ventas, setVentas] = useState<any>(null);
  const [inventario, setInventario] = useState<any>(null);
  const [tab, setTab] = useState<'ventas' | 'inventario'>('ventas');

  useEffect(() => { cargar(); }, [desde, hasta]);

  async function cargar() {
    const [v, i] = await Promise.all([
      api.get('/reportes/ventas', { params: { desde, hasta } }),
      api.get('/reportes/inventario'),
    ]);
    setVentas(v.data?.data);
    setInventario(i.data?.data);
  }

  async function descargar(tipo: 'ventas' | 'inventario', formato: 'pdf' | 'xlsx') {
    const url = tipo === 'ventas'
      ? `/api/reportes/ventas/exportar?desde=${desde}&hasta=${hasta}&formato=${formato}`
      : `/api/reportes/inventario/exportar?formato=${formato}`;

    const token = localStorage.getItem('panaderia_token');
    const resp = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) { alert('No se pudo generar el reporte'); return; }
    const blob = await resp.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `reporte-${tipo}-${desde}_${hasta}.${formato}`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function descargarCierre() {
    const token = localStorage.getItem('panaderia_token');
    const resp = await fetch(`/api/reportes/cierre-dia?fecha=${hasta}&formato=pdf`, { headers: { Authorization: `Bearer ${token}` } });
    if (!resp.ok) { alert('No se pudo generar el cierre'); return; }
    const blob = await resp.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `cierre-dia-${hasta}.pdf`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const r = ventas?.resumen;

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Reportes</h1>
          <p>Exportacion en PDF y Excel • Moneda base USD / cobro VES</p>
        </div>
      </header>

      <div className="card" style={{ padding: '16px 22px' }}>
        <div className="toolbar">
          <label className="field" style={{ width: 160 }}>
            <span>Desde</span>
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="field" style={{ width: 160 }}>
            <span>Hasta</span>
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <div style={{ flex: 1 }} />
          <button className="btn" onClick={descargarCierre}><i className="bi bi-file-earmark-text"></i> CIERRE Z (PDF)</button>
          <button className="btn" onClick={() => descargar(tab, 'pdf')}><i className="bi bi-file-earmark-pdf"></i> PDF</button>
          <button className="btn primary" onClick={() => descargar(tab, 'xlsx')}><i className="bi bi-file-earmark-excel"></i> EXCEL</button>
        </div>
      </div>

      <div className="toolbar">
        <button className={`btn ${tab === 'ventas' ? 'primary' : ''}`} onClick={() => setTab('ventas')}>VENTAS</button>
        <button className={`btn ${tab === 'inventario' ? 'primary' : ''}`} onClick={() => setTab('inventario')}>INVENTARIO</button>
      </div>

      {tab === 'ventas' && (
        <>
          <div className="grid-cards">
            <div className="mini-card"><div className="label">VENTAS</div><div className="value">{r?.ventas ?? 0}</div></div>
            <div className="mini-card"><div className="label">TOTAL USD</div><div className="value">$ {r?.total_usd?.toFixed(2) ?? '0.00'}</div></div>
            <div className="mini-card"><div className="label">TOTAL VES</div><div className="value">Bs. {r?.total_ves?.toFixed(2) ?? '0.00'}</div></div>
            <div className="mini-card"><div className="label">UTILIDAD</div><div className="value">$ {r?.utilidad_usd?.toFixed(2) ?? '0.00'}</div></div>
            <div className="mini-card"><div className="label">MARGEN</div><div className="value">{r?.margen_pct ?? 0}%</div></div>
            <div className="mini-card"><div className="label">TICKET PROMEDIO</div><div className="value">$ {r?.ticket_promedio_usd?.toFixed(2) ?? '0.00'}</div></div>
          </div>

          <div className="grid two">
            <div className="card">
              <div className="card-header"><h2>VENTAS POR DIA</h2></div>
              <div className="table-wrap">
                <table className="table compact">
                  <thead><tr><th>DIA</th><th className="num-col">VENTAS</th><th className="num-col">USD</th><th className="num-col">VES</th></tr></thead>
                  <tbody>
                    {ventas?.por_dia?.map((d: any) => (
                      <tr key={d.dia}>
                        <td>{d.dia}</td>
                        <td className="num-col">{d.ventas}</td>
                        <td className="num-col">$ {d.total_usd.toFixed(2)}</td>
                        <td className="num-col">Bs. {d.total_ves.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card">
              <div className="card-header"><h2>TOP PRODUCTOS</h2></div>
              <div className="table-wrap">
                <table className="table compact">
                  <thead><tr><th>PRODUCTO</th><th className="num-col">UNID.</th><th className="num-col">USD</th><th className="num-col">UTILIDAD</th></tr></thead>
                  <tbody>
                    {ventas?.por_producto?.slice(0, 15).map((p: any) => (
                      <tr key={p.codigo}>
                        <td>{p.descripcion}</td>
                        <td className="num-col">{p.unidades}</td>
                        <td className="num-col">$ {p.total_usd.toFixed(2)}</td>
                        <td className="num-col">$ {(p.total_usd - p.costo_usd).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      )}

      {tab === 'inventario' && (
        <>
          <div className="grid-cards">
            <div className="mini-card"><div className="label">PRODUCTOS</div><div className="value">{inventario?.totales?.productos ?? 0}</div></div>
            <div className="mini-card"><div className="label">VALOR A COSTO</div><div className="value">$ {inventario?.totales?.valor_costo_usd?.toFixed(2) ?? '0.00'}</div></div>
            <div className="mini-card"><div className="label">VALOR A VENTA</div><div className="value">$ {inventario?.totales?.valor_venta_usd?.toFixed(2) ?? '0.00'}</div></div>
            <div className="mini-card"><div className="label">STOCK BAJO</div><div className="value">{inventario?.totales?.stock_bajo ?? 0}</div></div>
          </div>

          <div className="card">
            <div className="table-wrap" style={{ maxHeight: 520 }}>
              <table className="table compact">
                <thead>
                  <tr>
                    <th>CODIGO</th><th>DESCRIPCION</th><th>MARCA</th><th>PROVEEDOR</th>
                    <th className="num-col">COSTO</th><th className="num-col">VENTA</th><th className="center-col">IVA</th>
                    <th className="num-col">STOCK</th><th className="num-col">VALOR</th>
                  </tr>
                </thead>
                <tbody>
                  {inventario?.filas?.map((f: any) => (
                    <tr key={f.codigo}>
                      <td>{f.codigo}</td>
                      <td>{f.descripcion}</td>
                      <td>{f.marca || '-'}</td>
                      <td>{f.proveedor || '-'}</td>
                      <td className="num-col">$ {f.precio_costo_usd.toFixed(2)}</td>
                      <td className="num-col">$ {f.precio_venta_usd.toFixed(2)}</td>
                      <td className="center-col">{f.iva_pct}%</td>
                      <td className="num-col">{f.stock_actual}</td>
                      <td className="num-col">$ {f.valor_costo_usd.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
