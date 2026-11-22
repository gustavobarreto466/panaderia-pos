# Demo pública en Vercel (solo frontend)

Esta guía sirve para publicar una **demostración** del sistema y mostrarlo a otras personas. **No es el sistema de la panadería**: no hay backend, no hay base de datos, no hay impresoras y los datos son inventados.

La instalación real sigue funcionando igual: SQLite en `backend/data/panaderia.db`, API en el servidor local, impresoras térmicas y puerto 4100/4000 según configuración.

---

## Cómo funciona

La demo se activa con la variable de entorno `VITE_DEMO=1` durante la compilación:

- `frontend/src/demo/mockApi.ts` instala un adaptador de axios: todas las llamadas a la API se responden con datos de ejemplo.
- Se entra automáticamente como **Administrador** (no pide contraseña).
- Los tickets se abren como una página HTML con el logo real del proyecto.
- Los reportes PDF/Excel descargan archivos de ejemplo.
- Aparece una insignia `DEMO · datos de ejemplo` abajo a la derecha.

Sin esa variable, la compilación es la de siempre y no carga el código de la demo.

---

## Desplegar en Vercel (desde el dashboard)

1. Sube este repositorio a GitHub (si aún no está).
2. En Vercel → **Add New… → Project** y selecciona el repositorio.
3. Configura:
   - **Root Directory:** `frontend`
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
   - **Install Command:** `npm install`
4. En **Environment Variables** agrega:

   | Name | Value |
   |---|---|
   | `VITE_DEMO` | `1` |

   Aplica la variable a **Production** (y a Preview si quieres verla también ahí).
5. Haz clic en **Deploy**.
6. Al terminar, Vercel muestra la URL pública. Entra y verás directamente el panel con datos de ejemplo.

> `frontend/vercel.json` ya incluye el rewrite SPA para que las rutas como `/pos` o `/reportes` no den 404 al recargar.

---

## Desplegar con Vercel CLI (opcional)

```bash
cd frontend
npm install -g vercel
vercel login
vercel link
vercel env add VITE_DEMO production
# escribir: 1
vercel --prod
```

---

## Verificar en local antes de subir

```bash
cd frontend
npm install
$env:VITE_DEMO = "1"      # PowerShell
npm run build
npm run preview
```

Abre `http://localhost:4173/pos`. Si la variable no está puesta, verás la pantalla de login normal apuntando a la API real.

En Bash sería:

```bash
VITE_DEMO=1 npm run build && npm run preview
```

---

## Qué se puede mostrar en la demo

- Panel con KPIs y top de productos.
- Punto de venta: buscar producto, agregar al carrito, cobrar con cualquier método y ver el ticket.
- Historial de ventas: filtros por **Cajero** y **Pago**, detalle, anulación y reimpresión de ticket.
- Inventario con sus filtros, movimientos y alertas de stock bajo.
- Caja, reportes, moneda, usuarios, impresoras, respaldos y atajos.
- Los cambios se guardan solo en memoria: al recargar la página vuelven los datos originales.

---

## Seguridad

- No subas `.env`, `*.db`, `backend/data/` ni respaldos al repositorio (ya están en `.gitignore`).
- La demo no incluye productos, clientes ni ventas reales; todo está escrito a mano en `mockApi.ts`.
- Si alguna pantalla nueva llama a un endpoint no simulado, verás en la consola `[demo] Ruta no simulada`. Agrégala al mock antes de mostrarla.
