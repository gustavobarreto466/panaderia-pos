import os from 'os';
import { crearApp, inicializar } from './app';
import { env } from './config/env';
import { cerrarDb } from './db/database';
import { estadoMoneda } from './modules/moneda/moneda.service';
import { iniciarRespaldoAutomatico } from './modules/respaldos/respaldos.service';

/**
 * PUNTO DE ENTRADA DEL SERVIDOR (PC SERVIDOR de la LAN).
 *
 * Este proceso:
 *  - Aloja la base de datos SQLite (unica fuente de verdad).
 *  - Expone la API REST para las otras 2 PCs.
 *  - Sirve el frontend compilado a los 3 equipos.
 *  - Emite eventos en tiempo real (SSE) para sincronizar el stock.
 */

async function main(): Promise<void> {
  console.log('');
  console.log('  ============================================================');
  console.log('   SISTEMA POS PANADERIA - SERVIDOR LAN');
  console.log('  ============================================================');
  console.log('');

  inicializar();
  iniciarRespaldoAutomatico();

  const app = crearApp();
  const moneda = estadoMoneda();

  const interfaces = os.networkInterfaces();
  const ips: string[] = [];
  for (const lista of Object.values(interfaces)) {
    for (const i of lista ?? []) {
      if (i.family === 'IPv4' && !i.internal) ips.push(i.address);
    }
  }

  const servidor = app.listen(env.puerto, env.host, () => {
    console.log(`[OK] Base de datos: ${env.dbPath}`);
    console.log(`[OK] Moneda base: ${moneda.base} | Moneda de cobro: ${moneda.cobro} | Tasa: 1 USD = ${moneda.tasa} Bs.`);
    console.log('');
    console.log('  Direcciones de acceso para las otras computadoras:');
    ips.forEach((ip) => console.log(`    ->  http://${ip}:${env.puerto}`));
    console.log(`    ->  http://localhost:${env.puerto}  (en este equipo)`);
    console.log('');
    console.log('  Usuarios iniciales:');
    console.log('    admin / admin123    (Administrador)');
    console.log('    caja1 / caja123     (Caja 1)');
    console.log('    caja2 / caja123     (Caja 2)');
    console.log('    PIN de anulacion del admin: 1234');
    console.log('');
    console.log('  ============================================================');
    console.log('');
  });

  servidor.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[ERROR] El puerto ${env.puerto} ya esta en uso.`);
      console.error('        Cierre el otro proceso o cambie el puerto en .env (PORT=4001).');
      process.exit(1);
    }
    throw err;
  });

  // Apagado ordenado: cierra la base de datos para no dejarla corrupta
  const apagar = (senal: string) => {
    console.log(`\n[SISTEMA] ${senal}: cerrando de forma ordenada...`);
    servidor.close(() => {
      cerrarDb();
      console.log('[SISTEMA] Servidor detenido correctamente.');
      process.exit(0);
    });
    // Salida forzada si algo se queda colgado
    setTimeout(() => {
      cerrarDb();
      process.exit(0);
    }, 4000);
  };

  process.on('SIGINT', () => apagar('SIGINT (Ctrl+C)'));
  process.on('SIGTERM', () => apagar('SIGTERM'));
  process.on('uncaughtException', (err) => {
    console.error('[FATAL] Excepcion no controlada:', err);
    apagar('uncaughtException');
  });
  process.on('unhandledRejection', (reason) => {
    console.error('[AVISO] Promesa rechazada sin manejar:', reason);
  });
}

main();
