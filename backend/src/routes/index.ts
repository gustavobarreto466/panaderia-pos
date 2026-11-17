import { Router } from 'express';
import { ok } from '../utils/http';

import authRoutes from '../modules/auth/auth.routes';
import catalogosRoutes from '../modules/catalogos/catalogos.routes';
import inventarioRoutes from '../modules/inventario/inventario.routes';
import ventasRoutes from '../modules/ventas/ventas.routes';
import cajaRoutes from '../modules/caja/caja.routes';
import reportesRoutes from '../modules/reportes/reportes.routes';
import monedaRoutes from '../modules/moneda/moneda.routes';
import dashboardRoutes from '../modules/dashboard/dashboard.routes';
import eventosRoutes from '../modules/eventos/eventos.routes';
import usuariosRoutes from '../modules/usuarios/usuarios.routes';
import clientesRoutes from '../modules/clientes/clientes.routes';
import hotkeysRoutes from '../modules/hotkeys/hotkeys.routes';
import respaldosRoutes from '../modules/respaldos/respaldos.routes';

const router = Router();

/* --- Publico --- */
router.get('/salud', (_req, res) =>
  ok(res, { estado: 'ok', hora: new Date().toISOString() })
);

/** Ping para verificar que la IP del servidor responde desde la LAN. */
router.get('/ping', (_req, res) => res.json({ ok: true, pong: true, ts: Date.now() }));

/* --- Autenticado --- */
router.use('/auth', authRoutes);
router.use('/catalogos', catalogosRoutes);
router.use('/inventario', inventarioRoutes);
router.use('/ventas', ventasRoutes);
router.use('/caja', cajaRoutes);
router.use('/reportes', reportesRoutes);
router.use('/moneda', monedaRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/eventos', eventosRoutes);
router.use('/clientes', clientesRoutes);
router.use('/hotkeys', hotkeysRoutes);

/* --- Respaldos de la base (solo admin) --- */
router.use('/respaldos', respaldosRoutes);

/* --- Usuarios (solo admin) --- */
router.use('/usuarios', usuariosRoutes);

export default router;
