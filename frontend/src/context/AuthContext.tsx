import { createContext, useContext, useEffect, useState } from 'react';
import api from '../services/api';

interface Usuario {
  id: number;
  usuario: string;
  nombre: string;
  rol: 'admin' | 'cajero' | 'supervisor';
}

interface AuthContextType {
  usuario: Usuario | null;
  token: string | null;
  loading: boolean;
  login: (usuario: string, password: string, terminal?: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(() => {
    const s = localStorage.getItem('panaderia_usuario');
    return s ? JSON.parse(s) : null;
  });
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('panaderia_token'));
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (token && !usuario) {
      api.get('/auth/me').then((r) => {
        const u = r.data?.data?.usuario;
        if (u) {
          setUsuario(u);
          localStorage.setItem('panaderia_usuario', JSON.stringify(u));
        }
      }).catch(() => logout());
    }
  }, []);

  async function login(usuario: string, password: string, terminal?: string) {
    setLoading(true);
    try {
      const r = await api.post('/auth/login', { usuario, password, terminal });
      const data = r.data?.data;
      setToken(data.token);
      setUsuario(data.usuario);
      localStorage.setItem('panaderia_token', data.token);
      localStorage.setItem('panaderia_usuario', JSON.stringify(data.usuario));
    } finally {
      setLoading(false);
    }
  }

  function logout() {
    setToken(null);
    setUsuario(null);
    localStorage.removeItem('panaderia_token');
    localStorage.removeItem('panaderia_usuario');
    window.location.href = '/login';
  }

  return <AuthContext.Provider value={{ usuario, token, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
