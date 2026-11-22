# 🥖 Panadería POS — Sistema de punto de venta en red local

Sistema completo para una panadería con **3 equipos conectados por LAN**: 1 PC servidor (base de datos central) y 2 PCs de caja. Incluye punto de venta táctil, inventario sincronizado, dashboard, reportes PDF/Excel, roles, anulación con PIN, impresión térmica 58/80 mm y **doble moneda (USD de referencia / VES de cobro)**.

```
┌─────────────────────────── RED LOCAL (switch / router) ───────────────────────────┐
│                                                                                    │
│   PC 1 · SERVIDOR                 PC 2 · CAJA 1              PC 3 · CAJA 2          │
│   ┌─────────────────────┐        ┌──────────────┐          ┌──────────────┐        │
│   │ Node + Express      │◄──────►│ Navegador    │          │ Navegador    │        │
│   │ SQLite (panaderia.db)│  HTTP  │ http://IP:4000│          │ http://IP:4000│       │
│   │ React (dist)         │        └──────────────┘          └──────────────┘        │
│   └─────────────────────┘              ▲                         ▲                  │
│        ▲                               │                         │                  │
│        └──────────── Tablet / móvil (Expo) ──────────────────────┘                  │
└────────────────────────────────────────────────────────────────────────────────────┘
```

Toda la lógica y los datos viven **solo en el servidor**. Las cajas son clientes HTTP: no hay base de datos duplicada, por lo que no existen ventas duplicadas ni bloqueos entre equipos.

---

## Estructura del proyecto

```
panaderia-pos/
├── database/
│   └── 01_esquema.sql          # Esquema SQLite completo (tablas, vistas, triggers)
├── backend/                    # API REST + servidor del frontend compilado
│   ├── src/
│   │   ├── config/             # Variables de entorno
│   │   ├── db/                 # Conexión SQLite (WAL) y datos iniciales
│   │   ├── middleware/         # Autenticación JWT y roles
│   │   ├── modules/
│   │   │   ├── auth/           # Login, PIN de anulación, cambio de contraseña
│   │   │   ├── catalogos/      # Productos, categorías, marcas, proveedores
│   │   │   ├── inventario/     # Stock, movimientos, alertas
│   │   │   ├── ventas/         # Venta transaccional, tickets, anulación
│   │   │   ├── caja/           # Apertura/cierre de caja, arqueo
│   │   │   ├── reportes/       # PDF (pdfkit) y Excel (exceljs)
│   │   │   ├── moneda/         # Tasa USD/VES y configuración
│   │   │   ├── dashboard/      # Indicadores del día/semana/mes
│   │   │   ├── eventos/        # Sincronización en vivo (SSE)
│   │   │   └── usuarios/       # Alta/edición/baja de cajeros
│   │   ├── routes/             # Montaje de /api
│   │   ├── utils/              # Dinero, fechas, respuestas HTTP
│   │   ├── app.ts              # Express + entrega del frontend
│   │   └── index.ts            # Arranque
│   ├── .env.example
│   └── data/panaderia.db       # (se crea solo en el primer arranque)
├── frontend/                   # React 18 + TypeScript + Vite
│   └── src/
│       ├── components/         # Layout, modal, rutas protegidas
│       ├── context/            # Sesión, moneda y tema
│       ├── pages/              # Login, POS, Productos, Inventario, Ventas, Caja...
│       ├── services/api.ts     # Cliente HTTP con token
│       └── styles/             # Tema claro/oscuro y componentes
├── mobile/                     # App React Native (Expo) para tablet/celular
│   ├── App.tsx
│   └── src/screens/            # Login, POS, Inventario, Resumen
├── docs/                       # Instalación, red, base de datos, manuales
└── package.json                # Scripts raíz (dev/build/start)
```

---

## Requisitos

| Componente | Versión |
|---|---|
| Node.js | 20 LTS o superior (probado con 22) |
| npm | 10+ |
| Windows | 10/11 en las 3 PCs (también funciona en Linux/macOS) |
| Red | Switch o router LAN; IP fija para el servidor |
| Impresora | Térmica 58 u 80 mm (USB/Windows o red ESC/POS puerto 9100) |

`better-sqlite3` se instala como módulo nativo precompilado; si npm intenta compilarlo, instale **Visual Studio Build Tools** con "Desarrollo para el escritorio con C++".

---

## Puesta en marcha rápida (desarrollo)

```bash
# 1. Instalar dependencias de la raíz, del backend y del frontend
npm install
npm run install:all

# 2. Configurar el servidor
copy backend\.env.example backend\.env     # PowerShell: Copy-Item
#    Edite JWT_SECRET y, si hace falta, PORT

# 3. Levantar API (4000) + web (5173) con recarga en caliente
npm run dev
```

- Web de desarrollo: <http://localhost:5173>
- API: <http://localhost:4000/api/salud>

La base `backend/data/panaderia.db` se crea sola en el primer arranque, aplica `database/01_esquema.sql` y carga los datos de ejemplo (23 productos de panadería, categorías, usuarios y tasa inicial 36,50 Bs/USD).

### Usuarios iniciales

| Usuario | Contraseña | Rol | Terminal | PIN anulación |
|---|---|---|---|---|
| `admin` | `admin123` | Administrador | Administrador | `1234` |
| `caja1` | `caja123` | Cajero | Caja 1 | — |
| `caja2` | `caja123` | Cajero | Caja 2 | — |

> En el login se elige primero la terminal en el desplegable. El usuario se completa automáticamente y cada terminal solo acepta su cuenta asignada.

> Cambie las contraseñas y el PIN desde **Configuración → Seguridad** antes de usar el sistema en producción.

---

## Producción en el servidor (una sola vez)

```bash
npm install
npm run install:all
npm run build          # compila backend/dist y frontend/dist
npm start              # sirve API + interfaz en http://IP_DEL_SERVIDOR:4000
```

También puede usar `iniciar-servidor.bat` en Windows para compilar (si hace falta) y arrancar con doble clic. Para que el servidor arranque solo al encender la PC, ejecute `configurar-arranque-automatico.ps1` como administrador (ver documento 08).

El backend detecta `frontend/dist` y lo publica en la raíz, así que **las cajas solo abren el navegador** en `http://IP_DEL_SERVIDOR:4000` (sin instalar nada más). En la instalación actual del negocio la IP es `192.168.0.158`.

Para **detener** el servidor (o antes de reiniciarlo):

```powershell
Get-NetTCPConnection -LocalPort 4000 -State Listen | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

Los registros de la última ejecución quedan en `backend/logs/servidor.log`.

Pasos detallados (IP fija, firewall, arranque automático, respaldos) en **[docs/01-instalacion.md](docs/01-instalacion.md)**.

---

## Funcionalidades principales

**Punto de venta**
- Búsqueda por código o nombre, botones de acceso rápido (pan francés, golfeados, cachitos…).
- **Lector de códigos de barras**: al escanear, el producto se agrega automáticamente al carrito. Los códigos se asignan desde el catálogo de productos.
- Venta por unidad y por peso (kg), con teclado numérico y pantalla táctil.
- Totales automáticos en USD y VES con la tasa del día, IVA y vuelto.
- Pagos mixtos: efectivo, tarjeta, punto de venta, transferencia, pago móvil.
- Ticket térmico 58/80 mm por navegador o ESC/POS directo por TCP. El valor por defecto es 58 mm.
- Identificacion del cliente al cobrar: busqueda por cedula; si es nuevo se piden nombre, apellido y cedula.
- Botón de cobro con `idempotency_key`: un doble clic o un reintento **no duplica la venta**.
- Interfaz con **tema oscuro/claro** conmutable desde la barra superior; la preferencia se guarda por equipo.

**Inventario**
- Stock en tiempo real compartido por las 3 PCs.
- Ficha completa: código, código de barras, descripción, costo, precio de venta, ítems existentes, % IVA, valor en dólares, proveedor, marca.
- Entradas/salidas con motivo, alertas de stock mínimo y valorización del inventario.

**Administración**
- Dashboard diario/semanal/mensual, top de productos, formas de pago, ventas por hora.
- CRUD de productos, categorías, marcas y proveedores, con historial de cambios.
- Historial de ventas, reimpresión de ticket y anulación con **PIN de administrador** (devuelve el stock).
- Caja: apertura con fondo, movimientos, cierre y arqueo.
- Reportes y exportación real a **PDF** y **Excel (.xlsx)**.
- Usuarios con roles `admin`, `supervisor`, `cajero` y bitácora de auditoría.

**Conectividad**
- Eventos en vivo por SSE (`/api/eventos`): las cajas ven el stock actualizado sin recargar.
- Concurrencia centralizada: transacciones `BEGIN IMMEDIATE`, numeración atómica y WAL.

---

## Documentación

| Documento | Contenido |
|---|---|
| [docs/01-instalacion.md](docs/01-instalacion.md) | Instalación paso a paso, IP fija, firewall, arranque automático |
| [docs/02-arquitectura-red.md](docs/02-arquitectura-red.md) | Diagrama, flujo de una venta, concurrencia y sincronización |
| [docs/03-base-de-datos.md](docs/03-base-de-datos.md) | Diccionario de tablas, vistas y respaldos |
| [docs/04-impresoras.md](docs/04-impresoras.md) | Impresora térmica 58/80 mm, ESC/POS y pruebas |
| [docs/05-manual-usuario.md](docs/05-manual-usuario.md) | Manual diario: vender, anular, inventario, caja, reportes |
| [docs/06-api.md](docs/06-api.md) | Endpoints REST y ejemplos con `curl` |
| [docs/07-app-movil.md](docs/07-app-movil.md) | App Expo para tablet/celular |
| [docs/08-puesta-en-marcha-panaderia.md](docs/08-puesta-en-marcha-panaderia.md) | Guía rápida para dejar el sistema funcionando en la panadería |
| [docs/09-demo-vercel.md](docs/09-demo-vercel.md) | Demo pública del frontend en Vercel con datos de ejemplo (`VITE_DEMO=1`) |

---

## Notas importantes

- **Respaldo**: use `respaldar-base.ps1` para respaldar en caliente, o copie `backend/data/panaderia.db` con el servidor detenido. Es el único archivo con datos reales.
- **No** copie la base de datos a las PCs clientes: todas trabajan contra el servidor.
- El puerto debe estar permitido en el firewall de Windows (`4000/TCP`).
- Si cambia la IP del servidor, actualice el acceso en las cajas y `EXPO_PUBLIC_API_URL` en la app móvil.
