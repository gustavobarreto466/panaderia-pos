-- =============================================================================
--  PANADERIA POS - ESQUEMA DE BASE DE DATOS (SQLite)
--  Moneda base de referencia : USD  (los precios del catalogo se guardan en USD)
--  Moneda de cobro           : VES  (se calcula con la tasa snapshot de la venta)
--  Codificacion             : UTF-8
--  Motor                    : SQLite 3 (WAL) - better-sqlite3
-- =============================================================================

PRAGMA foreign_keys = ON;

-- -----------------------------------------------------------------------------
-- 1. SEGURIDAD / USUARIOS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario           TEXT    NOT NULL UNIQUE,          -- login corto: "admin", "cajero1"
  nombre            TEXT    NOT NULL,
  password_hash     TEXT    NOT NULL,                 -- bcrypt
  rol               TEXT    NOT NULL CHECK (rol IN ('admin','cajero','supervisor')),
  pin_anulacion     TEXT    NULL,                     -- bcrypt, para anular ventas
  activo            INTEGER NOT NULL DEFAULT 1,
  ultimo_acceso     TEXT    NULL,
  creado_en         TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizado_en    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_usuarios_rol ON usuarios(rol, activo);

-- Terminales fisicas registradas (caja 1, caja 2, tablet...)
CREATE TABLE IF NOT EXISTS terminales (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        TEXT    NOT NULL UNIQUE,
  token         TEXT    NOT NULL UNIQUE,              -- token de la PC cliente
  ultimo_ping   TEXT    NULL,
  activo        INTEGER NOT NULL DEFAULT 1,
  creado_en     TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- -----------------------------------------------------------------------------
-- 2. CATALOGO MAESTRO
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categorias (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre        TEXT    NOT NULL UNIQUE,
  descripcion   TEXT    NULL,
  color         TEXT    NOT NULL DEFAULT '#2f6fed',
  icono         TEXT    NOT NULL DEFAULT 'package',
  -- 1 = la categoria lleva inventario (valida y descuenta stock al vender).
  -- 0 = no lleva inventario (ej: Panes: el precio depende de los materiales).
  controla_stock INTEGER NOT NULL DEFAULT 1 CHECK (controla_stock IN (0,1)),
  activo        INTEGER NOT NULL DEFAULT 1,
  creado_en     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS marcas (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre    TEXT    NOT NULL UNIQUE,
  activo    INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS proveedores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL UNIQUE,
  rif        TEXT    NULL,
  telefono   TEXT    NULL,
  email      TEXT    NULL,
  direccion  TEXT    NULL,
  dias_pago  INTEGER NOT NULL DEFAULT 0,             -- credito en dias
  activo     INTEGER NOT NULL DEFAULT 1,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS productos (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo             TEXT    NOT NULL UNIQUE,          -- ej: "PAN-001"
  codigo_barras      TEXT    NULL,                     -- codigo del lector (opcional, unico)
  descripcion        TEXT    NOT NULL,                 -- ej: "Pan Frances"
  categoria_id       INTEGER NULL REFERENCES categorias(id) ON DELETE SET NULL,
  marca_id           INTEGER NULL REFERENCES marcas(id)         ON DELETE SET NULL,
  proveedor_id       INTEGER NULL REFERENCES proveedores(id)     ON DELETE SET NULL,
  -- Tipo de venta: 'unidad' (piezas) o 'peso' (kg, se cobra por gramaje)
  tipo_venta         TEXT    NOT NULL DEFAULT 'unidad' CHECK (tipo_venta IN ('unidad','peso')),
  unidad_medida      TEXT    NOT NULL DEFAULT 'UND',    -- UND, KG, DOCENA, PAQUETE
  -- PRECIOS BASE EN DOLARES (moneda de referencia del catalogo)
  precio_costo_usd   REAL    NOT NULL DEFAULT 0,
  precio_venta_usd   REAL    NOT NULL DEFAULT 0,
  -- IVA aplicado a este producto (%)
  iva_pct            REAL    NOT NULL DEFAULT 16,
  -- CONTROL DE EXISTENCIAS
  stock_actual       REAL    NOT NULL DEFAULT 0,      -- en unidad_medida (UND o KG)
  stock_minimo       REAL    NOT NULL DEFAULT 0,      -- umbral de alerta
  stock_maximo       REAL    NULL,
  -- Control de concurrencia optimista
  version            INTEGER NOT NULL DEFAULT 1,      -- se incrementa en cada moviminento
  -- Presentacion en el POS
  acceso_rapido      INTEGER NOT NULL DEFAULT 0,      -- boton de acceso rapido
  color              TEXT    NULL,
  imagen             TEXT    NULL,
  activo             INTEGER NOT NULL DEFAULT 1,
  creado_en          TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizado_en     TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (categoria_id) REFERENCES categorias(id),
  FOREIGN KEY (marca_id)     REFERENCES marcas(id),
  FOREIGN KEY (proveedor_id) REFERENCES proveedores(id),
  CHECK (precio_venta_usd >= 0),
  CHECK (precio_costo_usd >= 0),
  CHECK (stock_actual >= 0)
);
CREATE INDEX IF NOT EXISTS idx_productos_categoria ON productos(categoria_id, activo);
CREATE INDEX IF NOT EXISTS idx_productos_activo    ON productos(activo, acceso_rapido);
CREATE INDEX IF NOT EXISTS idx_productos_codigo    ON productos(codigo);
CREATE INDEX IF NOT EXISTS idx_productos_stock     ON productos(stock_actual, stock_minimo);

-- -----------------------------------------------------------------------------
-- 3. MOVIMIENTOS DE INVENTARIO (entradas / salidas / ajustes / ventas)
--    Bitacora append-only: el stock_actual de productos es la suma/cache.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS movimientos_inventario (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id         INTEGER NOT NULL REFERENCES productos(id) ON DELETE CASCADE,
  tipo                TEXT    NOT NULL CHECK (tipo IN ('entrada','salida','ajuste','venta','anulacion','devolucion','merma')),
  cantidad            REAL    NOT NULL,                -- + entrada, - salida
  stock_resultante    REAL    NOT NULL,
  costo_unitario_usd  REAL    NOT NULL DEFAULT 0,
  precio_venta_usd    REAL    NOT NULL DEFAULT 0,
  proveedor_id        INTEGER NULL REFERENCES proveedores(id) ON DELETE SET NULL,
  usuario_id          INTEGER NULL REFERENCES usuarios(id)  ON DELETE SET NULL,
  venta_id            INTEGER NULL,                    -- referencia si proviene de una venta
  referencia          TEXT    NULL,                    -- # factura, guia, lote
  nota                TEXT    NULL,
  creado_en           TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mov_prod  ON movimientos_inventario(producto_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_mov_fecha ON movimientos_inventario(creado_en);
CREATE INDEX IF NOT EXISTS idx_mov_venta ON movimientos_inventario(venta_id);

-- -----------------------------------------------------------------------------
-- 4. MONEDA / TASA DE CAMBIO
--    Tasa unica vigente por fecha (1 USD = X VES). Snapshot en cada venta.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tasas_cambio (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha     TEXT    NOT NULL UNIQUE,                  -- YYYY-MM-DD
  usd_ves   REAL    NOT NULL,                        -- 1 USD = usd_ves VES
  compra    REAL    NULL,                            -- tasa compra referencial
  venta     REAL    NULL,                            -- tasa venta referencial
  fuente    TEXT    NOT NULL DEFAULT 'manual',
  usuario_id INTEGER NULL REFERENCES usuarios(id) ON DELETE SET NULL,
  nota      TEXT    NULL,
  creado_en TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- -----------------------------------------------------------------------------
-- 5. CAJA (turnos de venta)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cajas (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id            INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  terminal_id           INTEGER NULL REFERENCES terminales(id) ON DELETE SET NULL,
  fecha_apertura        TEXT    NOT NULL DEFAULT (datetime('now')),
  fecha_cierre          TEXT    NULL,
  monto_inicial_usd     REAL    NOT NULL DEFAULT 0,
  monto_inicial_ves     REAL    NOT NULL DEFAULT 0,
  tasa_cambio           REAL    NOT NULL DEFAULT 0,
  total_efectivo_usd    REAL    NOT NULL DEFAULT 0,
  total_tarjeta_usd     REAL    NOT NULL DEFAULT 0,
  total_transf_usd      REAL    NOT NULL DEFAULT 0,
  total_pago_movil_usd  REAL    NOT NULL DEFAULT 0,
  esperado_efectivo_usd REAL    NOT NULL DEFAULT 0,
  diferencia_usd        REAL    NOT NULL DEFAULT 0,
  notas                 TEXT    NULL,
  estado                TEXT    NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta','cerrada')),
  cerrado_por           INTEGER NULL REFERENCES usuarios(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_cajas_estado ON cajas(estado, fecha_apertura);

-- Movimientos de efectivo dentro del turno (retiros / Depositos)
CREATE TABLE IF NOT EXISTS movimientos_caja (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  caja_id    INTEGER NOT NULL REFERENCES cajas(id) ON DELETE CASCADE,
  tipo       TEXT    NOT NULL CHECK (tipo IN ('entrada','salida','apertura','cierre','venta','anulacion')),
  monto_usd  REAL    NOT NULL DEFAULT 0,
  monto_ves  REAL    NOT NULL DEFAULT 0,
  concepto   TEXT    NULL,
  usuario_id INTEGER NULL REFERENCES usuarios(id) ON DELETE SET NULL,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_movcaja_caja ON movimientos_caja(caja_id, id DESC);

-- -----------------------------------------------------------------------------
-- 6. CLIENTES (registro para facturacion)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS clientes (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  cedula          TEXT    NOT NULL UNIQUE,             -- V-12345678 / E-12345678
  nombre          TEXT    NOT NULL,
  apellido        TEXT    NOT NULL,
  telefono        TEXT    NULL,
  email           TEXT    NULL,
  direccion       TEXT    NULL,
  notas           TEXT    NULL,
  activo          INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0,1)),
  creado_en       TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizado_en  TEXT    NOT NULL DEFAULT (datetime('now')),
  version         INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_clientes_nombre ON clientes(apellido, nombre);
CREATE INDEX IF NOT EXISTS idx_clientes_telefono ON clientes(telefono);

-- -----------------------------------------------------------------------------
-- 7. VENTAS (cabecera)
--    Idempotency_key evita ventas duplicadas por doble clic / reintento de red.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ventas (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  numero             TEXT    NOT NULL UNIQUE,          -- V-2026-000001
  caja_id            INTEGER NULL REFERENCES cajas(id) ON DELETE SET NULL,
  usuario_id         INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE RESTRICT,
  terminal_id        INTEGER NULL REFERENCES terminales(id) ON DELETE SET NULL,
  cliente_id         INTEGER NULL REFERENCES clientes(id) ON DELETE SET NULL,
  cliente            TEXT    NOT NULL DEFAULT 'P/consumidor',
  documento          TEXT    NULL,                     -- cedula / RIF
  fecha              TEXT    NOT NULL DEFAULT (datetime('now')),
  -- Valores en USD (base)
  subtotal_usd       REAL    NOT NULL DEFAULT 0,
  descuento_usd      REAL    NOT NULL DEFAULT 0,
  impuesto_usd       REAL    NOT NULL DEFAULT 0,
  total_usd          REAL    NOT NULL DEFAULT 0,
  costo_total_usd    REAL    NOT NULL DEFAULT 0,
  -- Snapshot de la tasa aplicada en ESTA venta
  tasa_cambio        REAL    NOT NULL DEFAULT 0,      -- 1 USD = tasa VES
  -- Valores cobrados en VES
  subtotal_ves       REAL    NOT NULL DEFAULT 0,
  descuento_ves      REAL    NOT NULL DEFAULT 0,
  impuesto_ves       REAL    NOT NULL DEFAULT 0,
  total_ves          REAL    NOT NULL DEFAULT 0,
  -- Estado
  estado             TEXT    NOT NULL DEFAULT 'completada' CHECK (estado IN ('completada','anulada')),
  anulada_por        INTEGER NULL REFERENCES usuarios(id) ON DELETE SET NULL,
  anulada_en         TEXT    NULL,
  motivo_anulacion   TEXT    NULL,
  idempotency_key    TEXT    NULL UNIQUE,
  observaciones      TEXT    NULL,
  creado_en          TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ventas_fecha  ON ventas(fecha);
CREATE INDEX IF NOT EXISTS idx_ventas_estado ON ventas(estado, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_ventas_usuario ON ventas(usuario_id, fecha DESC);

-- -----------------------------------------------------------------------------
-- 8. DETALLE DE VENTAS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS detalle_ventas (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  venta_id            INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
  producto_id         INTEGER NULL REFERENCES productos(id) ON DELETE SET NULL,
  codigo              TEXT    NOT NULL,                -- snapshot
  descripcion         TEXT    NOT NULL,                -- snapshot
  tipo_venta          TEXT    NOT NULL DEFAULT 'unidad',
  cantidad            REAL    NOT NULL,                -- piezas o KG
  precio_unitario_usd REAL    NOT NULL,                -- precio ya con descuento por unidad
  precio_lista_usd    REAL    NOT NULL DEFAULT 0,      -- precio de catalogo (antes de descuento)
  descuento_pct       REAL    NOT NULL DEFAULT 0,
  descuento_usd       REAL    NOT NULL DEFAULT 0,
  iva_pct             REAL    NOT NULL DEFAULT 16,
  base_imponible_usd  REAL    NOT NULL DEFAULT 0,
  impuesto_usd        REAL    NOT NULL DEFAULT 0,
  total_usd           REAL    NOT NULL DEFAULT 0,
  subtotal_ves        REAL    NOT NULL DEFAULT 0,
  impuesto_ves        REAL    NOT NULL DEFAULT 0,
  total_ves           REAL    NOT NULL DEFAULT 0,
  costo_unitario_usd  REAL    NOT NULL DEFAULT 0,
  total_costo_usd     REAL    NOT NULL DEFAULT 0,
  created_at          TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_det_venta    ON detalle_ventas(venta_id);
CREATE INDEX IF NOT EXISTS idx_det_producto ON detalle_ventas(producto_id, id DESC);

-- -----------------------------------------------------------------------------
-- 9. FORMAS DE PAGO (una venta puede tener varias: efectivo + tarjeta + ...)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pagos_venta (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  venta_id       INTEGER NOT NULL REFERENCES ventas(id) ON DELETE CASCADE,
  metodo         TEXT    NOT NULL CHECK (metodo IN ('efectivo','tarjeta','transferencia','pago_movil','punto_venta','credito')),
  monto_usd      REAL    NOT NULL DEFAULT 0,
  monto_ves      REAL    NOT NULL DEFAULT 0,
  recibido_usd   REAL    NOT NULL DEFAULT 0,           -- efectivo entregado por el cliente
  recibido_ves   REAL    NOT NULL DEFAULT 0,
  vuelto_usd     REAL    NOT NULL DEFAULT 0,           -- vuelto / cambio
  vuelto_ves     REAL    NOT NULL DEFAULT 0,
  referencia     TEXT    NULL,                        -- # autorizacion, ref. transferencia
  creado_en      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pagos_venta ON pagos_venta(venta_id);

-- -----------------------------------------------------------------------------
-- 10. CONFIGURACION (clave/valor) + IMPRESORAS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS configuracion (
  clave       TEXT PRIMARY KEY,
  valor       TEXT NULL,
  tipo        TEXT NOT NULL DEFAULT 'texto' CHECK (tipo IN ('texto','numero','decimal','booleano','json')),
  descripcion TEXT NULL,
  actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS impresoras (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL,
  tipo       TEXT    NOT NULL DEFAULT 'escpos' CHECK (tipo IN ('escpos','navegador')),
  direccion_ip TEXT  NULL,                            -- 192.168.1.50 (LAN)
  puerto     INTEGER NOT NULL DEFAULT 9100,
  ancho      TEXT    NOT NULL DEFAULT '80' CHECK (ancho IN ('58','80')),
  copias     INTEGER NOT NULL DEFAULT 1,
  activa     INTEGER NOT NULL DEFAULT 1,
  creado_en  TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Atajos de teclado del punto de venta (configurables desde el modulo Hotkeys)
CREATE TABLE IF NOT EXISTS hotkeys (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  accion        TEXT    NOT NULL UNIQUE,
  tecla         TEXT    NOT NULL,
  descripcion   TEXT    NOT NULL,
  grupo         TEXT    NOT NULL DEFAULT 'Ventas',
  activo        INTEGER NOT NULL DEFAULT 1,
  actualizado_en TEXT   NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_hotkeys_grupo ON hotkeys(grupo, activo);

-- -----------------------------------------------------------------------------
-- 11. SECUENCIAS (numeracion atomica, segura bajo concurrencia)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS secuencias (
  nombre   TEXT PRIMARY KEY,
  valor    INTEGER NOT NULL DEFAULT 0,
  anio     INTEGER NULL
);

-- -----------------------------------------------------------------------------
-- 12. AUDITORIA / BITACORA
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auditoria (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  usuario_id    INTEGER NULL REFERENCES usuarios(id) ON DELETE SET NULL,
  usuario_nombre TEXT NULL,
  accion        TEXT NOT NULL,                        -- crear / actualizar / anular / eliminar
  entidad       TEXT NOT NULL,                        -- producto / venta / usuario ...
  entidad_id    INTEGER NULL,
  datos_antes   TEXT NULL,                            -- JSON
  datos_despues TEXT NULL,                            -- JSON
  ip            TEXT NULL,
  creado_en     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_auditoria_fecha   ON auditoria(creado_en DESC);
CREATE INDEX IF NOT EXISTS idx_auditoria_entidad ON auditoria(entidad, entidad_id);

-- -----------------------------------------------------------------------------
-- 13. EVENTOS DE SINCRONIZACION (SSE / tiempo real entre las 3 PCs)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS eventos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo       TEXT NOT NULL,                           -- stock.actualizado / venta.creada ...
  payload    TEXT NOT NULL,                           -- JSON
  origen     TEXT NULL,                               -- terminal que emitio
  creado_en  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_eventos_fecha ON eventos(id DESC);

-- -----------------------------------------------------------------------------
-- 14. VISTAS DE APOYO
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS v_inventario;
CREATE VIEW v_inventario AS
SELECT
  p.id                AS producto_id,
  p.codigo,
  p.descripcion,
  p.tipo_venta,
  p.unidad_medida,
  c.nombre            AS categoria,
  m.nombre            AS marca,
  pr.nombre           AS proveedor,
  p.precio_costo_usd,
  p.precio_venta_usd,
  p.iva_pct,
  p.stock_actual      AS items_existentes,
  p.stock_minimo,
  p.stock_maximo,
  (p.stock_actual * p.precio_costo_usd)                AS valor_costo_usd,
  (p.stock_actual * p.precio_venta_usd)                AS valor_venta_usd,
  CASE WHEN p.stock_actual <= p.stock_minimo THEN 1 ELSE 0 END AS stock_bajo,
  p.activo,
  p.actualizado_en
FROM productos p
LEFT JOIN categorias  c  ON p.categoria_id = c.id
LEFT JOIN marcas      m  ON p.marca_id     = m.id
LEFT JOIN proveedores pr ON p.proveedor_id = pr.id;

DROP VIEW IF EXISTS v_ventas_detalle;
CREATE VIEW v_ventas_detalle AS
SELECT
  v.id AS venta_id, v.numero, v.fecha, v.estado, v.cliente, v.usuario_id,
  u.nombre AS cajero,
  v.tasa_cambio,
  v.subtotal_usd, v.descuento_usd, v.impuesto_usd, v.total_usd, v.costo_total_usd,
  v.subtotal_ves, v.descuento_ves, v.impuesto_ves, v.total_ves,
  d.id AS detalle_id, d.codigo, d.descripcion, d.cantidad, d.tipo_venta,
  d.precio_unitario_usd, d.descuento_pct, d.iva_pct,
  d.total_usd, d.total_ves, d.total_costo_usd
FROM ventas v
JOIN detalle_ventas d ON d.venta_id = v.id
LEFT JOIN usuarios u   ON u.id = v.usuario_id;

-- -----------------------------------------------------------------------------
-- 15. TRIGGERS de actualizacion de timestamps
-- -----------------------------------------------------------------------------
CREATE TRIGGER IF NOT EXISTS trg_productos_upd
AFTER UPDATE ON productos
FOR EACH ROW
BEGIN
  UPDATE productos SET actualizado_en = datetime('now') WHERE id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_usuarios_upd
AFTER UPDATE ON usuarios
FOR EACH ROW
BEGIN
  UPDATE usuarios SET actualizado_en = datetime('now') WHERE id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_clientes_upd
AFTER UPDATE ON clientes
FOR EACH ROW
BEGIN
  UPDATE clientes SET actualizado_en = datetime('now'), version = OLD.version + 1 WHERE id = OLD.id;
END;
