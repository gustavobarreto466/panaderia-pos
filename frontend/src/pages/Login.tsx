import { useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import ThemeToggle from '../components/ThemeToggle';
import './auth.css';

const TERMINALES = [
  { valor: 'ADMIN', etiqueta: 'Administrador', usuario: 'admin' },
  { valor: 'CAJA-01', etiqueta: 'Caja 1', usuario: 'caja1' },
  { valor: 'CAJA-02', etiqueta: 'Caja 2', usuario: 'caja2' },
] as const;

export default function Login() {
  const { login, loading } = useAuth();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [terminal, setTerminal] = useState('');
  const [error, setError] = useState('');
  const passwordRef = useRef<HTMLInputElement>(null);

  function cambiarTerminal(valor: string) {
    const opcion = TERMINALES.find((t) => t.valor === valor);
    setTerminal(valor);
    setUsuario(opcion?.usuario ?? '');
    setPassword('');
    setError('');
    passwordRef.current?.focus();
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await login(usuario, password, terminal);
      window.location.href = '/pos';
    } catch (err: any) {
      setError(err.response?.data?.error?.mensaje || 'Error al iniciar sesion');
    }
  }

  return (
    <div className="login-bg">
      <ThemeToggle compact floating />
      <div className="login-card">
        <div className="login-header">
          <div className="login-logo"><i className="bi bi-bag-check"></i></div>
          <h1>Panaderia POS</h1>
          <p>Sistema Punto de Venta - Red Local</p>
        </div>

        <form onSubmit={enviar} className="login-form">
          <label>
            <span>Terminal / Caja</span>
            <select value={terminal} onChange={(e) => cambiarTerminal(e.target.value)} autoFocus required>
              <option value="" disabled>
                Seleccione terminal / caja
              </option>
              {TERMINALES.map((t) => (
                <option key={t.valor} value={t.valor}>
                  {t.etiqueta}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Usuario</span>
            <input
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              placeholder="Seleccione una terminal"
              autoComplete="username"
              required
            />
          </label>
          <label>
            <span>Contrasena</span>
            <input
              ref={passwordRef}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>

          {error && <div className="login-error">{error}</div>}

          <button className="login-btn" disabled={loading}>
            {loading ? 'Ingresando...' : 'INICIAR SESION'}
          </button>
        </form>
      </div>
    </div>
  );
}
