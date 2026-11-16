import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { PublicRoute, ProtectedRoute } from './components/ProtectedRoute';
import Login from './pages/Login';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import PuntoVenta from './pages/PuntoVenta';
import Productos from './pages/Productos';
import Inventario from './pages/Inventario';
import Ventas from './pages/Ventas';
import Caja from './pages/Caja';
import Reportes from './pages/Reportes';
import Moneda from './pages/Moneda';
import Configuracion from './pages/Configuracion';
import Hotkeys from './pages/Hotkeys';

export default function App() {
  const { usuario } = useAuth();

  return (
    <Routes>
      <Route element={<PublicRoute />}>
        <Route path="/login" element={<Login />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route path="/" element={<Navigate to="/pos" replace />} />
          <Route path="/pos" element={<PuntoVenta />} />
          <Route path="/productos" element={<Productos />} />
          <Route path="/inventario" element={<Inventario />} />
          <Route path="/ventas" element={<Ventas />} />
          <Route path="/caja" element={<Caja />} />
          <Route path="/moneda" element={<Moneda />} />
          <Route path="/hotkeys" element={<Hotkeys />} />
          {usuario?.rol === 'admin' && (
            <>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/reportes" element={<Reportes />} />
              <Route path="/configuracion" element={<Configuracion />} />
            </>
          )}
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/pos" replace />} />
    </Routes>
  );
}
