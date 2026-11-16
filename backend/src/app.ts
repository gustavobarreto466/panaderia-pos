import express, { Application } from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { env } from './config/env';
import { manejadorErrores } from './utils/http';
import routes from './routes';
import { getDb } from './db/database';
import { ensureConfiguracion } from './db/seed';

export function crearApp(): Application {
  const app = express();

  // --- Middlewares base ---
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true }));

  // --- Cabeceras de seguridad basicas ---
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  // --- Log simple de peticiones ---
  app.use((req, res, next) => {
    const inicio = Date.now();
    res.on('finish', () => {
      if (req.path !== '/api/salud') {
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - inicio}ms)`);
      }
    });
    next();
  });

  // --- API ---
  app.use('/api', routes);

  // --- Frontend compilado (modo produccion) ---
  if (fs.existsSync(env.frontendDist)) {
    app.use(express.static(env.frontendDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(env.frontendDist, 'index.html'));
    });
    console.log(`[WEB] Frontend servido desde ${env.frontendDist}`);
  } else {
    app.get('/', (_req, res) => {
      res.json({
        ok: true,
        mensaje:
          'API del Sistema POS Panaderia. El frontend no esta compilado en este servidor; use el modo de desarrollo o compile el frontend.',
        api: '/api/salud',
      });
    });
  }

  // --- Errores ---
  app.use(manejadorErrores);

  return app;
}

/** Inicializa la base de datos y carga los datos iniciales. */
export function inicializar(): void {
  getDb();
  ensureConfiguracion();
}
