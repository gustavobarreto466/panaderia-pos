import { Router } from 'express';
import { z } from 'zod';
import { requiereAuth, requiereRol } from '../../middleware/auth';
import {
  cierreDiaPDF,
  inventarioExcel,
  inventarioPDF,
  reporteInventario,
  reporteVentas,
  ventasExcel,
  ventasPDF,
} from './reportes.service';
import { asyncHandler, ok, validar } from '../../utils/http';
import { desplazarDias, hoyISO } from '../../utils/fechas';

const router = Router();
router.use(requiereAuth, requiereRol('admin'));

function rangoDesdeQuery(q: any) {
  const hoy = hoyISO();
  return {
    desde: (q.desde as string) || desplazarDias(-30),
    hasta: (q.hasta as string) || hoy,
  };
}

/* ===================== REPORTES (JSON) ===================== */

/** GET /api/reportes/ventas */
router.get(
  '/ventas',
  asyncHandler(async (req, res) => {
    return ok(res, reporteVentas(rangoDesdeQuery(req.query)));
  })
);

/** GET /api/reportes/inventario */
router.get(
  '/inventario',
  asyncHandler(async (req, res) => {
    return ok(res, reporteInventario({ soloActivos: req.query.activos !== '0' }));
  })
);

/* ===================== EXPORTACIONES ===================== */

/** GET /api/reportes/ventas/exportar?formato=xlsx|pdf */
router.get(
  '/ventas/exportar',
  asyncHandler(async (req, res) => {
    const formato = ((req.query.formato as string) || 'xlsx').toLowerCase();
    const rango = rangoDesdeQuery(req.query);

    if (formato === 'pdf') {
      const buffer = await ventasPDF(rango);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="reporte-ventas-${rango.desde}_${rango.hasta}.pdf"`
      );
      return res.send(buffer);
    }

    const buffer = await ventasExcel(rango);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="reporte-ventas-${rango.desde}_${rango.hasta}.xlsx"`
    );
    return res.send(buffer);
  })
);

/** GET /api/reportes/inventario/exportar?formato=xlsx|pdf */
router.get(
  '/inventario/exportar',
  asyncHandler(async (req, res) => {
    const formato = ((req.query.formato as string) || 'xlsx').toLowerCase();

    if (formato === 'pdf') {
      const buffer = await inventarioPDF();
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', 'attachment; filename="reporte-inventario.pdf"');
      return res.send(buffer);
    }

    const buffer = await inventarioExcel();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="reporte-inventario.xlsx"');
    return res.send(buffer);
  })
);

/** GET /api/reportes/cierre-dia?fecha=YYYY-MM-DD&formato=pdf */
router.get(
  '/cierre-dia',
  asyncHandler(async (req, res) => {
    const fecha = (req.query.fecha as string) || hoyISO();
    const formato = ((req.query.formato as string) || 'pdf').toLowerCase();
    const buffer = await cierreDiaPDF(fecha);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="cierre-dia-${fecha}.pdf"`);
    return res.send(buffer);
  })
);

export default router;
