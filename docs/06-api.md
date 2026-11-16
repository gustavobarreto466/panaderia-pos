# 06 · API REST

Base: `http://IP_DEL_SERVIDOR:4000/api`

Todas las respuestas exitosas tienen la forma:

```json
{ "ok": true, "data": { }, "total": 0 }
```

Los errores:

```json
{
  "ok": false,
  "error": { "codigo": "DATOS_INVALIDOS", "mensaje": "Datos invalidos", "detalles": [] }
}
```

Códigos: `400` datos inválidos · `401` sin sesión · `403` sin permisos · `404` no existe · `409` conflicto · `500` error interno.

Salvo `/salud`, `/ping` y `/auth/login`, todos los endpoints requieren:

```
Authorization: Bearer <token>
```

En los ejemplos se usa `curl.exe` de Windows con la variable `$TOKEN`.

---

## 1. Autenticación

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/salud` | público | Estado del servicio |
| GET | `/ping` | público | Prueba de red (sin auth) |
| POST | `/auth/login` | público | Devuelve token + usuario + tasa |
| GET | `/auth/me` | auth | Usuario actual y si tiene PIN |
| POST | `/auth/pin` | auth | Crear/cambiar PIN de anulación |
| POST | `/auth/cambiar-password` | auth | Cambiar contraseña |

```powershell
$login = curl.exe -s -X POST http://192.168.1.10:4000/api/auth/login `
  -H "Content-Type: application/json" `
  -d '{\"usuario\":\"admin\",\"password\":\"admin123\",\"terminal\":\"ADMIN\"}' | ConvertFrom-Json
$TOKEN = $login.data.token
```

Valores válidos de `terminal`: `ADMIN` (usuario `admin`), `CAJA-01` (usuario `caja1`) y `CAJA-02` (usuario `caja2`). Cada terminal rechaza las cuentas que no le corresponden.

---

## 2. Catálogo

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/catalogos/productos?q=&categoria_id=&stock_bajo=1&acceso_rapido=1` | auth | Lista/filtra productos (incluye código de barras) |
| GET | `/catalogos/productos/codigo-barras/:codigo` | auth | Busca un producto activo por código de barras exacto |
| GET | `/catalogos/productos/:id` | auth | Ficha de un producto |
| POST | `/catalogos/productos` | admin, supervisor | Crear producto |
| PUT | `/catalogos/productos/:id` | admin, supervisor | Editar producto |
| DELETE | `/catalogos/productos/:id` | admin | Eliminar o desactivar |
| GET/POST/PUT/DELETE | `/catalogos/categorias[/:id]` | según método | Categorías |
| GET/POST/PUT/DELETE | `/catalogos/marcas[/:id]` | según método | Marcas |
| GET/POST/PUT/DELETE | `/catalogos/proveedores[/:id]` | según método | Proveedores |
| GET | `/catalogos/terminales` | auth | Terminales registradas |

```json
POST /api/catalogos/productos
{
  "codigo": "PAN-001",
  "codigo_barras": "7591234567890",
  "descripcion": "Pan frances",
  "categoria_id": 1,
  "marca_id": null,
  "proveedor_id": null,
  "tipo_venta": "unidad",
  "unidad_medida": "und",
  "precio_costo_usd": 0.12,
  "precio_venta_usd": 0.30,
  "iva_pct": 0,
  "stock_actual": 100,
  "stock_minimo": 20,
  "acceso_rapido": 1
}
```

---

## 3. Inventario

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/inventario?stock_bajo=1` | auth | Ficha completa con costo, venta, IVA, valor USD, proveedor, marca |
| GET | `/inventario/resumen` | auth | Totales del inventario |
| GET | `/inventario/alertas` | auth | Productos bajo el mínimo |
| GET | `/inventario/movimientos?producto_id=&desde=&hasta=` | auth | Historial de entradas/salidas |
| POST | `/inventario/movimientos` | admin, supervisor | Entrada, salida, ajuste |
| POST | `/inventario/movimientos/rapido` | admin, supervisor | Movimiento desde el POS |

```json
POST /api/inventario/movimientos
{
  "producto_id": 1,
  "tipo": "entrada",
  "cantidad": 50,
  "costo_unitario_usd": 0.12,
  "proveedor_id": 2,
  "nota": "Factura proveedor 00123"
}
```

---

## 4. Clientes

| Metodo | Ruta | Rol | Descripcion |
|---|---|---|---|
| GET | `/clientes?q=&incluir_inactivos=1` | auth | Listar o buscar clientes |
| GET | `/clientes/cedula/:cedula` | auth | Buscar por cedula (lo usa el POS) |
| GET | `/clientes/:id` | auth | Ficha de un cliente |
| POST | `/clientes` | auth | Registrar cliente nuevo |
| PUT | `/clientes/:id` | auth | Actualizar datos |
| DELETE | `/clientes/:id` | admin | Baja logica (activo = 0) |

La cedula se normaliza automaticamente: `87654321` y `V-87654321` se guardan como `V-87654321`.

```json
POST /api/clientes
{
  "cedula": "V-12345678",
  "nombre": "Ana",
  "apellido": "Perez",
  "telefono": "0414-1234567"
}
```

Si la cedula ya existe el servidor responde `409` e incluye el cliente existente en `error.detalles.cliente`.

---

## 5. Ventas

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| POST | `/ventas` | auth | Registrar venta (transaccional, idempotente) |
| GET | `/ventas?desde=&hasta=&estado=&usuario_id=&q=` | auth | Historial paginado |
| GET | `/ventas/:id` | auth | Venta con detalle y pagos |
| POST | `/ventas/:id/anular` | admin | Anular con motivo + PIN |
| GET | `/ventas/:id/ticket?ancho=58\|80` | auth | Ticket HTML imprimible (por defecto 58 mm) |
| POST | `/ventas/:id/imprimir` | auth | Enviar ESC/POS a impresora de red |
| GET | `/ventas/impresoras/lista` | auth | Impresoras registradas |
| POST | `/ventas/impresoras` | admin, supervisor | Agregar impresora |
| PUT | `/ventas/impresoras/:id` | admin, supervisor | Editar impresora |
| DELETE | `/ventas/impresoras/:id` | admin | Eliminar impresora |
| POST | `/ventas/impresoras/probar` | admin, supervisor | Ticket de prueba |

### Crear venta

```json
POST /api/ventas
{
  "productos": [
    { "producto_id": 1, "cantidad": 2 },
    { "producto_id": 5, "cantidad": 0.5 }
  ],
  "pagos": [
    {
      "metodo": "efectivo",
      "monto_ves": 72.27,
      "recibido_ves": 100,
      "monto_usd": 1.98,
      "recibido_usd": 2.74
    }
  ],
  "cliente_id": 7,
  "cliente": "Consumidor final",
  "idempotency_key": "caja1-1730000000-a1b2c3"
}
```

Reglas:

- `pagos` debe cubrir el total en USD (tolerancia 0.01) **y** en VES (tolerancia 0.5).
- Para **efectivo + tarjeta**, envíe dos pagos: uno con `metodo: "efectivo"` por la parte pagada en efectivo (incluya `recibido_usd` si hay vuelto) y otro con `metodo: "tarjeta"` por el restante.
- Si omite `monto_usd`, se calcula desde `monto_ves` con la tasa del día (y viceversa).
- Envíe siempre `idempotency_key`; repetir la misma clave devuelve la venta original.
- `cantidad` admite decimales para productos por peso.
- Envie `cliente_id` para asociar la venta al cliente registrado. El servidor guarda una copia de nombre, apellido y cedula en la venta, por lo que el ticket conserva esos datos aunque el cliente se edite despues.
- Cada venta tiene un `factura_id` visible que empieza en `0` y se incrementa automaticamente (`#0`, `#1`, ...). El `id` interno sigue siendo la clave de la base de datos.
- En `GET /ventas?q=` puede buscar por `factura_id` escribiendo el numero (`5`) o con `#` (`#5`). Numeros de hasta 6 digitos se interpretan como ID; cadenas mas largas (como una cedula sin prefijo) se buscan como texto.
- La busqueda exacta por ID de factura ignora el rango `desde`/`hasta`, para encontrar facturas antiguas aunque el historial este filtrado por fecha.

Respuesta:

```json
{
  "ok": true,
  "data": {
    "venta": {
      "id": 42,
      "factura_id": 41,
      "numero": "V-2026-000042",
      "total_usd": 1.98,
      "total_ves": 72.27,
      "tasa_cambio": 36.5
    },
    "detalle": [ ],
    "pagos": [ ]
  },
  "numero": "V-2026-000042"
}
```

### Anular

```json
POST /api/ventas/42/anular
{ "motivo": "Cobro duplicado al cliente", "pin_admin": "1234" }
```

### Imprimir en red

```json
POST /api/ventas/42/imprimir
{ "direccion_ip": "192.168.1.50", "puerto": 9100, "ancho": "80", "copias": 1 }
```

---

## 6. Caja

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/caja/estado` | Caja abierta del usuario/turno |
| POST | `/caja/abrir` | Abrir caja con fondo inicial |
| POST | `/caja/:id/cerrar` | Cerrar con conteo de efectivo |
| GET | `/caja/:id/movimientos` | Movimientos del turno |
| GET | `/caja/historial` | Cierres anteriores |

```json
POST /api/caja/abrir   { "fondo_inicial_usd": 10, "fondo_inicial_ves": 500 }
POST /api/caja/3/cerrar { "efectivo_contado_usd": 120.5, "efectivo_contado_ves": 4300, "observacion": "Sin novedad" }
```

---

## 7. Moneda

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/moneda/estado` | auth | Moneda base/cobro, tasa vigente, variación |
| GET | `/moneda/tasas?limite=60` | auth | Historial de tasas |
| GET | `/moneda/historico?dias=30` | auth | Serie para gráficos |
| POST | `/moneda/tasas` | admin, supervisor | Registrar tasa del día |
| GET | `/moneda/config` | admin | Parámetros del negocio |
| PUT | `/moneda/config` | admin | Cambiar un parámetro |

```json
POST /api/moneda/tasas { "fecha": "2026-10-29", "usd_ves": 38.75, "fuente": "BCV" }
PUT  /api/moneda/config { "clave": "TICKET_ANCHO", "valor": "58" }
```

---

## 8. Dashboard y eventos

> Las rutas `/dashboard/*` requieren rol **admin**.

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/dashboard/resumen` | Totales día/ayer/semana/mes, top productos, alertas, serie de 14 días |
| GET | `/dashboard/actividad?limite=15` | Movimientos recientes |
| GET | `/dashboard/ventas-recientes?limite=10` | Últimas ventas |
| GET | `/eventos` | Stream SSE en vivo (token por query: `?token=`) |
| GET | `/eventos/recientes` | Últimos eventos guardados |

---

## 9. Reportes

> Todas las rutas `/reportes/*` requieren rol **admin**.

| Método | Ruta | Formato |
|---|---|---|
| GET | `/reportes/ventas?desde=&hasta=` | JSON |
| GET | `/reportes/inventario?activos=1` | JSON |
| GET | `/reportes/ventas/exportar?desde=&hasta=&formato=pdf\|xlsx` | Archivo |
| GET | `/reportes/inventario/exportar?formato=pdf\|xlsx` | Archivo |
| GET | `/reportes/cierre-dia?fecha=YYYY-MM-DD&formato=pdf` | PDF |

```powershell
curl.exe -s -H "Authorization: Bearer $TOKEN" `
  "http://192.168.1.10:4000/api/reportes/ventas/exportar?desde=2026-10-01&hasta=2026-10-31&formato=xlsx" `
  -o ventas-octubre.xlsx
```

Como el navegador no envía cabeceras en un enlace directo, el frontend descarga los archivos con `fetch` + `Blob`. Si usa una etiqueta `<a>`, agregue `?token=...` a la URL (el middleware acepta el token por query).

---

## 10. Usuarios (solo admin)

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/usuarios` | Lista con rol, estado y si tiene PIN |
| POST | `/usuarios` | Crear cajero/supervisor/admin |
| PUT | `/usuarios/:id` | Editar nombre, rol, estado, contraseña o PIN |
| DELETE | `/usuarios/:id` | Baja lógica (desactivar) |

```json
POST /api/usuarios
{
  "usuario": "cajero3",
  "nombre": "Ana Gomez",
  "password": "claveSegura123",
  "rol": "cajero",
  "pin_anulacion": "4321",
  "activo": 1
}
```

---

## 11. Hotkeys (atajos de teclado)

| Método | Ruta | Rol | Descripción |
|---|---|---|---|
| GET | `/hotkeys` | auth | Lista los atajos configurados |
| PUT | `/hotkeys` | admin, supervisor | Actualiza una o varias teclas |
| POST | `/hotkeys/restablecer` | admin, supervisor | Restaura los valores de fábrica |

Teclas permitidas: letras (`A-Z`), números (`0-9`) y teclas de función (`F1`-`F12`). No se permiten dos acciones activas con la misma tecla.

```json
PUT /api/hotkeys
{
  "hotkeys": [
    { "accion": "cobrar", "tecla": "C", "activo": 1 },
    { "accion": "buscar_producto", "tecla": "F2", "activo": 1 },
    { "accion": "pago_efectivo", "tecla": "1", "activo": 0 }
  ]
}
```

Acciones disponibles:

| Acción | Tecla por defecto | Uso |
|---|---|---|
| `cobrar` | `C` | Abrir el cobro y solicitar la cedula |
| `buscar_producto` | `F2` | Enfocar el buscador del POS |
| `escanear_codigo` | `F3` | Enfocar el campo del lector de códigos de barras |
| `imprimir_ticket` | `F8` | Imprimir o reimprimir la última factura |
| `pago_efectivo` | `1` | Seleccionar efectivo |
| `pago_tarjeta` | `2` | Seleccionar tarjeta |
| `pago_transferencia` | `3` | Seleccionar transferencia |
| `pago_movil` | `4` | Seleccionar pago móvil |
| `pago_mixto` | `5` | Seleccionar pago efectivo + tarjeta |
| `ayuda` | `F1` | Mostrar la ayuda de atajos en el POS |

`Enter` y `Esc` son teclas fijas de los diálogos: aceptan o cierran la ventana. En el aviso **¿Quieres imprimir factura?**, `Enter` imprime y `Esc` sale sin imprimir; la venta ya quedó registrada.

---

## 12. Prueba rápida completa

```powershell
$base = "http://localhost:4000/api"
$t = (curl.exe -s -X POST "$base/auth/login" -H "Content-Type: application/json" `
      -d '{\"usuario\":\"admin\",\"password\":\"admin123\"}' | ConvertFrom-Json).data.token

# Productos
curl.exe -s "$base/catalogos/productos" -H "Authorization: Bearer $t"

# Venta
curl.exe -s -X POST "$base/ventas" -H "Authorization: Bearer $t" -H "Content-Type: application/json" `
  -d '{\"productos\":[{\"producto_id\":1,\"cantidad\":1}],\"pagos\":[{\"metodo\":\"efectivo\",\"monto_usd\":0.30,\"recibido_usd\":1}],\"idempotency_key\":\"prueba-001\"}'

# Reporte
curl.exe -s "$base/dashboard/resumen" -H "Authorization: Bearer $t"
```
