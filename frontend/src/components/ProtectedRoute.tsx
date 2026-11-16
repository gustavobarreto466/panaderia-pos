import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function ProtectedRoute() {
  const { usuario, token } = useAuth();
  if (!token || !usuario) return <Navigate to="/login" replace />;
  return <Outlet />;
}

export function PublicRoute() {
  const { usuario, token } = useAuth();
  if (token && usuario) return <Navigate to="/pos" replace />;
  return <Outlet />;
}
