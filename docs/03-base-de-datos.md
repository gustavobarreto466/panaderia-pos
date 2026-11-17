# 03 · Base de datos, diccionario y respaldos

Motor: **SQLite 3** mediante `better-sqlite3` (embebido, sin servidor de BD).
Archivo único: `backend/data/panaderia.db` (configurable con `DB_PATH`).
Esquema: `database/01_esquema.sql` (se aplica automáticamente al arrancar; es idempotente).

---

## 1. Configuración aplicada al abrir la base

```sql
PRAGMA journal_mode = WAL;        -- lectores y escritor simultáneos
PRAGMA synchronous = NORMAL;      -- buen equilibrio seguridad/velocidad
PRAGMA foreign_keys = ON;         -- integridad referencial
PRAGMA busy_timeout = 8000;       -- espera hasta 8 s si la BD está ocupada
```

Se generan también `panaderia.db-wal` y `panaderia.db-shm`. **No los borre** mientras el servidor esté corriendo.

---

## 2. Tablas

### Seguridad

| Tabla | Para qué sirve | Campos clave |
|---|---|---|
| `usuarios` | Cuentas del sistema | `usuario` (único), `password_hash` (bcrypt), `rol` (`admin`/`supervisor`/`cajero`), `pin_anulacion` (bcrypt), `activo` |
| `terminales` | PCs/cajas registradas | `nombre`, `ip`, `tipo` |
| `auditoria` | Bitácora de acciones | `usuario_id`, `accion`, `entidad`, `datos_antes`, `datos_despues`, `creado_en` |

### Catálogo

| Tabla | Para qué sirve | Campos clave |
|---|---|---|
| `categorias` | Panes, tortas, bebidas… | `nombre`, `color`, `activo` |
| `marcas` | Marca del producto | `nombre` |
| `proveedores` | Quién surte | `nombre`, `rif`, `telefono`, `contacto` |
| `productos` | Ficha completa del artículo | `codigo`, `codigo_barras` (opcional, único), `descripcion`, `precio_costo_usd`, `precio_venta_usd`, `iva_pct`, `tipo_venta` (`unidad`/`peso`), `unidad_medida`, `stock_actual`, `stock_minimo`, `stock_maximo`, `acceso_rapido`, `version`, `activo` |
| `impresoras` | Impresoras configuradas | `nombre`, `tipo` (`escpos`/`navegador`), `direccion_ip`, `puerto`, `ancho` (`58`/`80`), `copias` |

> `productos.version` se incrementa en cada cambio de stock. Si dos operaciones intentan modificar la misma fila con una versión vieja, la segunda se rechaza y se reintenta: así nunca se "pisa" un descuento de stock.

### Operación

| Tabla | Para qué sirve | Campos clave |
|---|---|---|
| `clientes` | Registro de clientes para la factura | `cedula` (unico), `nombre`, `apellido`, `telefono`, `activo` |
| `ventas` | Cabecera de la factura | `numero` (único, `V-2026-000001`), `fecha`, `usuario_id`, `terminal`, `cliente_id`, `cliente` (snapshot), `documento` (cedula snapshot), `tasa_cambio`, `subtotal_usd`, `descuento_usd`, `impuesto_usd`, `total_usd`, `total_ves`, `costo_total_usd`, `estado` (`completada`/`anulada`), `idempotency_key` (único) |
| `detalle_ventas` | Renglones | `venta_id`, `producto_id`, `codigo`, `descripcion`, `cantidad`, `precio_unitario_usd`, `iva_pct`, `total_linea_usd`, `total_linea_ves` |
| `pagos_venta` | Formas de pago (pueden ser varias) | `metodo` (`efectivo`, `tarjeta`, `transferencia`, `pago_movil`, `punto_venta`, `credito`), `monto_usd`, `monto_ves`, `recibido_*`, `vuelto_*`, `referencia` |
| `movimientos_inventario` | Entradas y salidas de stock | `producto_id`, `tipo` (`entrada`/`salida`/`ajuste`/`venta`/`anulacion`), `cantidad`, `stock_resultante`, `costo_unitario_usd`, `venta_id`, `usuario_id`, `nota` |
| `tasas_cambio` | Una fila por fecha | `fecha` (única), `usd_ves`, `fuente`, `usuario_id` |
| `cajas` | Turnos de caja | `fecha_apertura`, `fondo_inicial_usd`, `estado` (`abierta`/`cerrada`), `total_ventas_usd`, `total_ves`, `cerrado_por` |
| `movimientos_caja` | Ingresos/egresos y arqueo | `caja_id`, `tipo`, `monto_usd`, `monto_ves`, `concepto` |
| `configuracion` | Parámetros del negocio | `clave`, `valor` (`NEGOCIO_NOMBRE`, `NEGOCIO_RIF`, `TICKET_ANCHO`, `PRECIOS_INCLUYEN_IVA`, …) |
| `hotkeys` | Atajos de teclado del POS | `accion` (único), `tecla`, `descripcion`, `grupo`, `activo` |
| `secuencias` | Numeración atómica | `nombre`, `valor` |
| `eventos` | Cola para SSE | `tipo`, `payload`, `creado_en` (se conservan los últimos ~200) |

### Vistas

| Vista | Contenido |
|---|---|
| `v_inventario` | Producto + categoría + marca + proveedor + stock + valores + bandera `stock_bajo` |
| `v_ventas_detalle` | Ventas con usuario, cantidad de ítems y totales |

### Triggers

- `trg_productos_upd`, `trg_usuarios_upd` y `trg_clientes_upd`: actualizan `actualizado_en` en cada `UPDATE`.

---

## 3. Consultas útiles

```sql
-- Últimas 10 ventas
SELECT numero, fecha, total_usd, total_ves, estado
FROM ventas ORDER BY id DESC LIMIT 10;

-- Productos con stock bajo
SELECT codigo, descripcion, stock_actual, stock_minimo
FROM productos WHERE activo = 1 AND stock_actual <= stock_minimo;

-- Ventas por método de pago del día
SELECT p.metodo, COUNT(DISTINCT p.venta_id) operaciones,
       ROUND(SUM(p.monto_usd), 2) usd, ROUND(SUM(p.monto_ves), 2) ves
FROM pagos_venta p JOIN ventas v ON v.id = p.venta_id
WHERE date(v.fecha) = date('now','localtime') AND v.estado = 'completada'
GROUP BY p.metodo;

-- Cambiar la tasa del día
INSERT INTO tasas_cambio (fecha, usd_ves, fuente)
VALUES (date('now','localtime'), 38.75, 'BCV')
ON CONFLICT(fecha) DO UPDATE SET usd_ves = excluded.usd_ves;
```

También puede usar **DB Browser for SQLite** (<https://sqlitebrowser.org>) con el servidor detenido, o la extensión SQLite de VS Code en modo lectura.

---

## 4. Respaldo

### Manual (recomendado: servidor detenido o en caliente con `.backup`)

```powershell
# Con el servidor detenido
Copy-Item backend\data\panaderia.db "D:\respaldos\panaderia-$(Get-Date -Format yyyyMMdd-HHmm).db"
```

### En caliente, sin detener el sistema (API de backup de SQLite)

```powershell
cd backend
node -e "const D=require('better-sqlite3');const d=new D('data/panaderia.db',{readonly:true});d.backup('D:/respaldos/panaderia-'+Date.now()+'.db').then(()=>{console.log('ok');process.exit(0)})"
```

### Automático con el Programador de tareas

1. Cree `C:\panaderia-pos\backup.ps1`:

```powershell
$destino = "D:\respaldos"
New-Item -ItemType Directory -Force -Path $destino | Out-Null
$fecha = Get-Date -Format "yyyyMMdd-HHmm"
Set-Location "C:\panaderia-pos\backend"
node -e "const D=require('better-sqlite3');const d=new D('data/panaderia.db',{readonly:true});d.backup('D:/respaldos/panaderia-$fecha.db').then(()=>process.exit(0))"
# Conservar solo los últimos 30 respaldos
Get-ChildItem $destino\panaderia-*.db | Sort-Object LastWriteTime -Descending |
  Select-Object -Skip 30 | Remove-Item -Force
```

2. Programador de tareas → tarea diaria a las 22:30 → `powershell.exe -ExecutionPolicy Bypass -File C:\panaderia-pos\backup.ps1`.

3. Copie la carpeta de respaldos a un disco externo o a la nube una vez por semana.

### Desde el panel del sistema (solo administrador)

En **Configuración → RESPALDOS**:

- **RESPALDAR AHORA** crea una copia en caliente, sin detener las cajas.
- La lista muestra fecha, tamaño y el estado del último respaldo.
- **DESCARGAR** baja el archivo `.db` al equipo desde donde se esté usando el sistema.
- El respaldo automático se crea cada 3 días a las 08:00 mientras el servidor esté
  encendido. Si el equipo estaba apagado cuando tocaba, se crea al arrancar (revisión
  al minuto) y luego sigue el ciclo de 3 días.
- Se conservan los últimos `BACKUP_RETENCION` archivos (30 por defecto) y los más
  viejos se borran automáticamente. El panel no muestra estos detalles técnicos.

Variables en `backend\.env`:

```ini
BACKUP_DIR=C:\respaldos        # carpeta de los respaldos
BACKUP_RETENCION=30            # cuántos se conservan
BACKUP_AUTO=1                  # 1 = activo, 0 = desactivado
BACKUP_DIAS=3                  # cada cuántos días se crea
BACKUP_HORA=08:00              # hora local (formato 24 h)
```

La restauración **no** se automatiza: se hace manualmente con el servidor detenido
(ver abajo) para no borrar datos reales por error.

### Restaurar

```powershell
# 1. Detener el servidor (pm2 stop / Ctrl+C / tarea)
# 2. Guardar la base actual por si acaso
Move-Item backend\data\panaderia.db backend\data\panaderia.rota.db
# 3. Restaurar
Copy-Item D:\respaldos\panaderia-20260115-2230.db backend\data\panaderia.db
# 4. Arrancar de nuevo
npm start
```

---

## 5. Mantenimiento

```sql
-- Verificar integridad (con el servidor detenido)
PRAGMA integrity_check;

-- Compactar y reorganizar (hacer respaldo antes)
VACUUM;

-- Actualizar estadísticas del planificador
ANALYZE;
```

Ejecute `VACUUM` una vez al mes si el local tiene mucho movimiento.

### Reiniciar la base de datos (¡borra todo!)

```powershell
# Detener el servidor
Remove-Item backend\data\panaderia.db*, -Force
npm start    # vuelve a crear el esquema y los datos de ejemplo
```

Úselo solo en una instalación nueva o en un entorno de pruebas.
