# 04 · Impresoras térmicas (58 mm y 80 mm)

El sistema soporta dos formas de imprimir. Puede usar una, otra, o ambas según la caja.

| Opción | Cómo funciona | Cuándo usarla |
|---|---|---|
| **A · Navegador** | El servidor genera un ticket HTML con `@page` de 58/80 mm y el navegador lo envía a la impresora instalada en Windows | Impresora USB conectada a la caja; no requiere red |
| **B · ESC/POS por red** | El servidor envía los bytes directamente a la impresora por TCP (puerto 9100) | Impresora Ethernet/WiFi; el ticket sale aunque la caja esté ocupada |

---

## 1. Opción A — Impresora USB en Windows (recomendada)

1. Instale el driver del fabricante (Xprinter, Epson TM-T20, Bixolon, Goojprt…).
2. En **Configuración → Dispositivos → Impresoras**, verifique que aparece y que imprime la página de prueba.
3. Establezca el tamaño de papel por defecto:
   - **58 mm** → ancho de papel 58 mm, área imprimible ~48 mm.
   - **80 mm** → ancho de papel 80 mm, área imprimible ~72 mm.
4. En el sistema: **Configuración → Negocio y ticket** → elija "Ancho de impresora" (58 mm recomendado u 80 mm).
5. En el POS, al finalizar la venta, pulse **Imprimir ticket**. Se abre una pestaña con el ticket y el diálogo de impresión de Windows.
6. En el diálogo:
   - Impresora: la térmica.
   - Márgenes: **Ninguno**.
   - Escala: **100 %**.
   - Desactive encabezado y pie de página del navegador.

> Consejo: en Chrome/Edge puede habilitar "Imprimir sin diálogo" con la política `PrintingAllowedBackgroundGraphicsModes`, pero para uso diario el diálogo con vista previa es más seguro.

### Detalles del ticket HTML

- Se genera en `GET /api/ventas/:id/ticket?ancho=58|80`.
- Usa fuente monoespaciada, 32 columnas (58 mm) o 48 columnas (80 mm).
- Incluye: datos del negocio, numero de factura, fecha/hora, cajero, terminal, cliente y cedula, renglones, IVA, total valor REF, total VES y pie configurable.
- Incluye nombre y cedula del cliente cuando la venta tiene `cliente_id`.
- Muestra el ID visible de factura (empieza en `#0`) y el total de items de la venta.
- Los montos en divisa usan el prefijo `REF` (valor de referencia) en lugar del simbolo `$`.
- No imprime encabezados del navegador porque el CSS define `@page { margin: 0 }`.

---

## 2. Opción B — Impresora de red ESC/POS

### 2.1 Configurar la impresora

1. Conecte la impresora al switch/router por Ethernet (o únase a su WiFi si es inalámbrica).
2. Obtenga su IP:
   - Imprima la "self test" manteniendo el botón FEED al encender (la mayoría muestra la IP), o
   - Revise la lista de dispositivos del router.
3. Fije esa IP (reserva DHCP) para que no cambie.
4. Compruebe conectividad desde el servidor:

```powershell
Test-NetConnection 192.168.1.50 -Port 9100
# TcpTestSucceeded : True
```

### 2.2 Registrarla en el sistema

1. **Configuración → Impresoras**.
2. Nombre: `Caja 1`, tipo: **Red ESC/POS**, IP `192.168.1.50`, puerto `9100`, ancho `58`.
3. **PROBAR IMPRESORA** → debe salir un ticket de prueba.
4. **AGREGAR**. La impresora queda disponible para las cajas.

### 2.3 Imprimir una venta

```
POST /api/ventas/:id/imprimir
{
  "direccion_ip": "192.168.1.50",
  "puerto": 9100,
  "ancho": "58",
  "copias": 1
}
```

El servidor arma el ticket en ESC/POS (negrita, alineación, corte de papel `GS V`) y lo envía por TCP. No necesita driver en Windows.

### Caracteres especiales

El ticket ESC/POS usa la página de códigos **CP437/Latin-1**. Evite emojis y símbolos fuera de Latin-1 en nombres de productos (á, é, í, ó, ú, ñ y ° funcionan correctamente).

---

## 3. Ancho de papel: diferencias

| | 58 mm | 80 mm |
|---|---|---|
| Columnas de texto | 32 | 48 |
| Uso típico | Ticket de mostrador | Ticket con más detalle / factura |
| Tamaño de fuente | 9-10 px | 10-11 px |
| Ancho CSS del ticket | 58 mm | 80 mm |

El valor por defecto es **58 mm**. Configure el ancho en dos lugares: la impresora (Configuración → Impresoras) y el ticket por defecto (Configuración → Negocio y ticket).

---

## 4. Solución de problemas

| Problema | Causa | Solución |
|---|---|---|
| Sale una hoja en blanco | Márgenes del navegador | Márgenes "Ninguno", escala 100 % |
| Ticket cortado a la derecha | Ancho mal configurado | Cambie 80 → 58 mm o ajuste el driver |
| Acentos raros en ESC/POS | Página de códigos | Use Latin-1; revise `ticket.service.ts` |
| `No se pudo conectar con la impresora` | IP/puerto incorrectos o firewall | `Test-NetConnection IP -Port 9100`; revise que esté en la misma red |
| Imprime pero no corta | Modelo sin cortador | Normal en impresoras económicas; separe el ticket a mano |
| La impresora se desconecta | IP dinámica | Configure reserva DHCP |
| Ticket con logo/encabezado del navegador | Opciones de impresión | Desactive encabezados y pies en el diálogo |

---

## 5. Configuración rápida recomendada para una panadería

- **Caja 1**: impresora termica USB 58 mm + opción navegador.
- **Caja 2**: impresora térmica USB 58 mm + opción navegador.
- **Servidor**: sin impresora; solo atiende la red.

Si más adelante agrega una impresora de red para comandas, registre una segunda impresora ESC/POS y envíe desde el POS el ticket a esa IP.
