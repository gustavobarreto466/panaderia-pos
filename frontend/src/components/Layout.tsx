import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useMoneda } from '../context/MonedaContext';
import ThemeToggle from './ThemeToggle';
import './Layout.css';

export default function Layout() {
  const { usuario, logout } = useAuth();
  const { moneda } = useMoneda();
  const navigate = useNavigate();

  const esAdmin = usuario?.rol === 'admin';

  const nav = [
    { to: '/pos', icon: 'bi-cart4', label: 'PUNTO DE VENTA', exact: true },
    ...(esAdmin ? [{ to: '/dashboard', icon: 'bi-speedometer2', label: 'DASHBOARD' }] : []),
    { to: '/productos', icon: 'bi-box-seam', label: 'PRODUCTOS' },
    { to: '/inventario', icon: 'bi-clipboard-data', label: 'INVENTARIO' },
    { to: '/ventas', icon: 'bi-receipt', label: 'VENTAS' },
    { to: '/caja', icon: 'bi-cash-stack', label: 'CAJA' },
    ...(esAdmin ? [{ to: '/reportes', icon: 'bi-file-earmark-bar-graph', label: 'REPORTES' }] : []),
    { to: '/moneda', icon: 'bi-currency-exchange', label: 'MONEDA' },
    { to: '/hotkeys', icon: 'bi-keyboard', label: 'HOTKEYS' },
  ];

  if (esAdmin) {
    nav.push({ to: '/configuracion', icon: 'bi-gear', label: 'CONFIGURACION' });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="brand">
            <div className="brand-logo"><i className="bi bi-bag-heart"></i></div>
            <div>
              <div className="brand-name">PANADERIA POS</div>
              <div className="brand-sub">Red Local • LAN</div>
            </div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <i className={`bi ${item.icon}`}></i>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="moneda-mini">
            <span className="moneda-titulo">TASA</span>
            <span className="moneda-valor">1 USD = {moneda?.tasa?.toFixed(2) || '0.00'} {moneda?.simbolo_cobro || 'Bs.'}</span>
          </div>
          <div className="usuario-mini">
            <div>
              <div className="usuario-nombre">{usuario?.nombre}</div>
              <div className="usuario-rol">{usuario?.rol.toUpperCase()}</div>
            </div>
            <button className="btn-logout" onClick={logout} title="Cerrar sesion">
              <i className="bi bi-box-arrow-right"></i>
            </button>
          </div>
        </div>
      </aside>

      <div className="app-content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="topbar-action" onClick={() => navigate('/pos')}>
              <i className="bi bi-cart4"></i> IR A CAJA
            </button>
          </div>
          <div className="topbar-right">
            <div className="topbar-pill">
              <i className="bi bi-wifi"></i> LAN • Conectado al servidor
            </div>
            <ThemeToggle />
            <div className="topbar-pill accent">
              <i className="bi bi-currency-dollar"></i> Base: USD / Cobro: VES
            </div>
          </div>
        </header>
        <main className="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
