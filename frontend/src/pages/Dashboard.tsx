import { useEffect, useState } from 'react';
import { useMoneda } from '../context/MonedaContext';
import api from '../services/api';

export default function Dashboard() {
  const { moneda } = useMoneda();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    api.get('/dashboard/resumen').then((r) => setData(r.data?.data));
  }, []);

  const kpi = (title: string, value: string, sub?: string) => (
    <div className="card kpi">
      <div className="kpi-title">{title}</div>
      <div className="kpi-value">{value}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  );

  return (
    <div className="page">
      <header className="page-header">
        <div>
          <h1>Panel de Control</h1>
          <p>Resumen en tiempo real • Moneda: {moneda?.base} (base) / {moneda?.cobro} (cobro)</p>
        </div>
      </header>

      <div className="grid kpi-grid">
        {kpi('VENTAS HOY (USD)', `$${data?.dia?.total_usd?.toFixed(2) || '0.00'}`, `Bs. ${(data?.dia?.total_usd * (moneda?.tasa || 0)).toFixed(2)}`)}
        {kpi('VENTAS HOY (VES)', `Bs. ${((data?.dia?.total_usd || 0) * (moneda?.tasa || 0)).toFixed(2)}`, `Ticket prom: $${data?.dia?.ticket_promedio_usd?.toFixed(2) || '0.00'}`)}
        {kpi('UTILIDAD HOY', `$${data?.dia?.utilidad_usd?.toFixed(2) || '0.00'}`, `Margen: ${data?.dia?.margen_pct || 0}%`)}
        {kpi('ALERTAS STOCK', String(data?.total_alertas_stock || 0), 'Productos bajo minimo')}
      </div>

      <div className="grid two">
        <div className="card">
          <div className="card-header">
            <h2>TOP PRODUCTOS (HOY)</h2>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>PRODUCTO</th>
                <th>UNIDADES</th>
                <th>TOTAL USD</th>
              </tr>
            </thead>
            <tbody>
              {data?.top_productos?.map((p: any) => (
                <tr key={p.codigo}>
                  <td>{p.descripcion}</td>
                  <td>{p.unidades}</td>
                  <td>${p.total_usd.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card">
          <div className="card-header">
            <h2>VENTAS POR FORMA DE PAGO</h2>
          </div>
          <table className="table">
            <thead>
              <tr>
                <th>METODO</th>
                <th>OPERACIONES</th>
                <th>TOTAL USD</th>
              </tr>
            </thead>
            <tbody>
              {data?.formas_pago?.map((p: any) => (
                <tr key={p.metodo}>
                  <td>{p.metodo.toUpperCase()}</td>
                  <td>{p.operaciones}</td>
                  <td>${p.total_usd.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
