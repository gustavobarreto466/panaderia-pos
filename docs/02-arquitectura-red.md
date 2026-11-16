# 02 · Arquitectura de red y concurrencia

## 1. Topología

```
                     ┌──────────────┐
                     │   Router     │
                     │ 192.168.1.1  │
                     └──────┬───────┘
                            │
                  ┌─────────┴──────────┐
                  │  Switch Gigabit    │
                  └──┬────────┬────────┘
                     │        │
      ┌──────────────┴──┐  ┌──┴──────────────┐
      │ PC 1 SERVIDOR   │  │ PC 2 CAJA 1     │
      │ 192.168.1.10    │  │ 192.168.1.21    │
      │                 │  │                 │
      │ Node :4000      │  │ Navegador       │
      │ SQLite WAL      │  │ http://...:4000 │
      │ frontend/dist   │  │                 │
      └────────┬────────┘  └─────────────────┘
               │
      ┌────────┴─────────┐     ┌──────────────────┐
      │ PC 3 CAJA 2      │     │ Tablet / móvil   │
      │ 192.168.1.22     │     │ Expo (opcional)  │
      └──────────────────┘     └──────────────────┘
```

- **Un solo proceso** escribe la base: el backend del servidor.
- Las cajas **nunca** abren el archivo `.db`; solo consumen JSON por HTTP.
- La impresora térmica de red (si existe) cuelga del switch y recibe ESC/POS desde el servidor.

### Puertos

| Puerto | Uso |
|---|---|
| 4000/TCP | API + interfaz web (abierto en el firewall) |
| 9100/TCP | Impresora térmica ESC/POS (salida desde el servidor) |
| 5173/TCP | Solo desarrollo (Vite); no se usa en producción |

---

## 2. Flujo completo de una venta

```
Caja 1                     Servidor (Node)                     SQLite
  │                              │                                │
  │ POST /api/ventas             │                                │
  │ {productos, pagos,           │                                │
  │  idempotency_key}            │                                │
  ├─────────────────────────────►│                                │
  │                              │ 1. Valida JWT + rol            │
  │                              │ 2. BEGIN IMMEDIATE ────────────►│  (lock de escritura)
  │                              │ 3. ¿idempotency_key ya existe? │
  │                              │      sí → devuelve la venta    │
  │                              │ 4. Lee tasa del día            │
  │                              │ 5. Verifica stock (version)    │
  │                              │ 6. Calcula IVA y totales       │
  │                              │ 7. INSERT venta + detalle      │
  │                              │ 8. UPDATE stock (version+1)    │
  │                              │ 9. INSERT movimientos_inventario
  │                              │10. INSERT pagos + movimientos_caja
  │                              │11. COMMIT ────────────────────►│
  │◄─────────────────────────────┤ {numero, total_usd, total_ves} │
  │                              │                                │
  │                              │ 12. Emite evento SSE a las 3 PCs
  │                              │                                │
  │  Imprime ticket (HTML/ESC-POS)                                │
```

Si el cliente pierde la conexión y reintenta con la **misma** `idempotency_key`, el servidor devuelve la venta ya creada: **no se cobra ni se descuenta stock dos veces**.

---

## 3. Cómo se evita duplicar o bloquear

| Riesgo | Mecanismo implementado |
|---|---|
| Dos cajas venden el último pan al mismo tiempo | `BEGIN IMMEDIATE` serializa las escrituras; la segunda transacción relee el stock real y responde error si no alcanza |
| Doble clic en "Cobrar" | `idempotency_key` única en `ventas` (índice UNIQUE) |
| Números de factura repetidos | Tabla `secuencias` con `UPDATE ... RETURNING` dentro de la transacción |
| Edición simultánea de un producto | Columna `version` en `productos` (control optimista) |
| Lecturas bloqueadas durante una venta | WAL (`journal_mode=WAL`) permite leer mientras se escribe |
| Bloqueos prolongados | `busy_timeout=8000` y reintentos con espera exponencial |
| Pérdida de datos por corte | WAL + `synchronous=NORMAL`, UPS recomendado |

Cada caja tiene su propio token y su nombre de terminal, que queda registrado en la venta y en la auditoría.

---

## 4. Sincronización en vivo (SSE)

- Endpoint: `GET /api/eventos` (requiere token).
- El servidor guarda los últimos eventos en la tabla `eventos` y los reenvía a todos los navegadores conectados.
- Eventos típicos: `venta_creada`, `venta_anulada`, `stock_actualizado`, `producto_actualizado`, `tasa_actualizada`.
- El frontend refresca el stock y los indicadores sin recargar la página.
- Si un navegador se desconecta, al reconectar recibe los eventos recientes y consulta los datos por API (no depende del stream).

---

## 5. Roles y permisos

| Acción | admin | supervisor | cajero |
|---|:--:|:--:|:--:|
| Vender / cobrar | ✅ | ✅ | ✅ |
| Abrir y cerrar caja | ✅ | ✅ | ✅ |
| Anular venta (con PIN) | ✅ | ❌ | ❌ |
| Crear/editar productos | ✅ | ✅ | ❌ |
| Ajustes de inventario | ✅ | ✅ | ❌ |
| Dashboard e indicadores | ✅ | ❌ | ❌ |
| Reportes y exportaciones | ✅ | ❌ | ❌ |
| Usuarios y configuración | ✅ | ❌ | ❌ |
| Cambiar tasa de cambio | ✅ | ✅ | ❌ |
| Ver historial de ventas | ✅ | ✅ | ✅ (solo lectura) |

El rol se guarda en el token **y** se revalida contra la base en cada petición: si el administrador desactiva a un cajero, su sesión deja de funcionar de inmediato.

---

## 6. Recomendaciones de red

1. **Cable** para las cajas y el servidor. El WiFi solo para la tablet.
2. **IP fija** (o reserva DHCP) para el servidor y las impresoras.
3. Switch dedicado o VLAN separada de la red de clientes del local.
4. **UPS** en el servidor y en el switch.
5. No exponga el puerto 4000 a Internet. Si necesita acceso remoto, use una VPN (WireGuard/Tailscale).
6. Antivirus: excluya la carpeta `backend\data` del escaneo en tiempo real para evitar bloqueos del archivo SQLite.
