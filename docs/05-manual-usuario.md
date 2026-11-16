# 05 · Manual de usuario

Guía para el día a día en la panadería. Está pensada para cajeros y administrador.

---

## 1. Ingresar al sistema

1. Abra el navegador en la caja (acceso directo "Panadería POS").
2. Escriba su **usuario** y **contraseña**.
3. Pulse **Iniciar sesión**.

La barra superior muestra su nombre, su rol y la **tasa del día** (Bs por USD). Si la tasa no es la correcta, avise al administrador antes de cobrar.

Para cambiar entre **modo oscuro** y **modo claro**, use el botón de sol/luna en la esquina superior derecha (también está disponible en la pantalla de ingreso). El sistema recuerda la preferencia en ese equipo.

---

## 2. Abrir la caja (inicio del turno)

1. Menú **Caja**.
2. Pulse **Abrir caja**.
3. Indique el **fondo inicial** en efectivo (USD y/o VES).
4. Confirme. La caja queda "abierta" y desde ese momento se registran los pagos del turno.

> Si el sistema indica que ya hay una caja abierta, es porque otra persona no la cerró. El administrador puede cerrarla desde el historial.

---

## 3. Vender (Punto de venta)

### 3.1 Agregar productos

- **Buscar**: escriba el código o parte del nombre en el buscador. Pulse el producto para agregarlo.
- **Lector de códigos de barras**: conecte el lector USB en modo teclado. Con el cursor en el buscador o en el campo **Escanear código** (atajo **F3**), escanee el producto. El lector envía **Enter** al terminar y el producto se agrega automáticamente al carrito. Si su lector no agrega Enter, configúrelo con sufijo **CR/Enter**.
  - Si el código no existe o el producto está inactivo, aparece un aviso en rojo; no se agrega nada.
  - Puede escanear varios productos seguidos: el campo queda listo para el siguiente código.
  - Si el producto es **por peso**, se agrega con `0.250` kg por defecto; luego ajuste el peso exacto.
- **Acceso rápido**: los botones grandes (pan francés, golfeados, cachitos…) agregan el producto con un toque.
- **Por peso (kg)**: al agregar se usa `0.250` kg por defecto. Haga clic en la cantidad que aparece entre `−` y `+`, escriba el peso exacto (por ejemplo `0.375` o `0,375`) y pulse **Enter**; el precio se recalcula automáticamente.
- **Cantidad**: use `+` / `−` para ajustar. En productos por peso también puede escribir el peso exacto con clic sobre la cantidad.

### 3.2 Cobrar

1. Revise el ticket de la derecha: ítems, subtotal, IVA, **total en USD** y **total en Bs**.
2. Pulse **Cobrar** (o la tecla **C**).
3. Identifique al cliente:
   - Escriba la **cedula** y pulse **Buscar** (o **Enter**).
   - Si ya existe, el sistema carga nombre y apellido automaticamente y deja el foco en **Cobrar**.
   - Si es nuevo, complete **nombre**, **apellido** y, opcionalmente, el telefono. Pulse **Registrar y cobrar** (o **Enter**).
4. Elija la forma de pago:
   - **Efectivo**: escriba el monto recibido en USD; el sistema calcula el **vuelto** en USD y Bs. Pulse **Enter** para pasar directo a identificar al cliente.
   - **Tarjeta / Punto de venta**: registre el monto y, si aplica, la referencia.
   - **Pago móvil / Transferencia**: registre el monto y el número de referencia.
   - **Efectivo + tarjeta** (atajo de fábrica: **5**): escriba el efectivo recibido. El sistema calcula automáticamente el **restante por tarjeta**. Si el efectivo cubre todo el total, muestra el **vuelto** y no cobra tarjeta.
5. Pulse **Cobrar** de nuevo (o **Enter**). Se registra la venta y se muestra su **ID de factura** (desde `#0`).

> Si el botón se presiona dos veces o se corta la conexión, **no se duplica la venta**: el sistema reconoce el intento con la misma clave.

### 3.3 Imprimir el ticket

- Al registrar la venta aparece el aviso **¿Quieres imprimir factura?**.
- Pulse **Enter** para imprimir o **Esc** para salir sin imprimir. La venta ya quedó registrada en ambos casos.
- Se abre una pestaña con el ticket. Pulse **Imprimir** y elija la impresora térmica.
- El ticket incluye el nombre y la cedula del cliente registrado en la venta.
- El ticket muestra el ID de factura (desde `#0`) y la cantidad total de items.
- En el diálogo: márgenes **Ninguno**, escala **100 %**, sin encabezados.
- Si la caja tiene impresora de red configurada, puede imprimirse directamente sin diálogo.
- Para reimprimir la última factura, use el botón **Imprimir ticket** o la tecla **F8**.

### 3.4 Atajos de teclado

Los atajos se pueden cambiar en el menú **Hotkeys**. Valores de fábrica:

| Tecla | Acción |
|---|---|
| **C** | Abrir el cobro y solicitar la cedula |
| **F2** | Ir al buscador de productos |
| **F3** | Ir al campo del lector de códigos de barras |
| **F8** | Imprimir o reimprimir la última factura |
| **1** | Seleccionar pago en efectivo |
| **2** | Seleccionar pago con tarjeta |
| **3** | Seleccionar pago por transferencia |
| **4** | Seleccionar pago móvil |
| **5** | Seleccionar pago efectivo + tarjeta |
| **F1** | Ver la ayuda de atajos |
| **Enter** | Aceptar / imprimir en el aviso de factura |
| **Esc** | Cerrar la ventana o salir sin imprimir |

- Las teclas de letras y números no se activan mientras la cajera escribe en un campo. Las teclas **F1** a **F12** sí funcionan siempre.
- El módulo **Hotkeys** comparte la configuración con las 3 cajas de la red local. Solo administradores y supervisores pueden cambiarla.

### 3.5 Anular una venta (solo administrador)

1. Menú **Ventas**, busque la factura (por número, fecha o cliente).
2. Pulse **Anular**.
3. Escriba el **motivo** (mínimo 5 caracteres) y el **PIN de administrador**.
4. Confirme. El stock vuelve al inventario y la venta queda marcada como **anulada**; no se borra del historial.

---

## 4. Inventario

Menú **Inventario**.

- **Buscar** por código, código de barras, nombre, marca o proveedor.
- La columna **Stock** se muestra en rojo cuando está en o por debajo del mínimo.
- Interruptor **Solo stock bajo** para ver solo lo que hay que reponer.
- **Resumen** (arriba): productos, unidades y valor del inventario a costo y a venta.

### Registrar entrada de mercancía

1. Pulse el producto → **Movimiento**.
2. Tipo: **Entrada**.
3. Cantidad (en unidades o kg), costo unitario, proveedor y nota (número de factura del proveedor).
4. Guardar. El stock se actualiza al instante en las 3 PCs.

### Ajuste por merma o conteo

Tipo **Ajuste**: indique la cantidad real contada. El sistema registra la diferencia y el motivo ("merma", "conteo físico", "producto vencido").

### Ficha del producto

Cada producto muestra: código, código de barras (si tiene), descripción, precio costo, precio venta, ítems existentes, % IVA, valor en dólares, proveedor y marca. El administrador puede editar cualquiera de estos campos en **Productos**.

---

## 5. Productos y categorías (administrador/supervisor)

Menú **Productos**:

- **Nuevo producto**: código (o se genera), **código de barras opcional**, descripción, categoría, marca, proveedor, tipo (unidad/peso), costo, precio de venta, % IVA, stock inicial y mínimo.
- **Agregar marca o proveedor al vuelo**: en el formulario del producto, abra la lista **Marca** o **Proveedor** y elija **+ Agregar marca...** o **+ Agregar proveedor...**. Escriba el nombre y pulse **Enter** (o el botón **AGREGAR**). El nuevo valor se guarda y queda seleccionado de inmediato; en las próximas compras aparecerá en la lista. Si el nombre ya existe, el sistema lo reutiliza en lugar de duplicarlo.
- **Código de barras**: para asignarlo, abra el producto y escanee el código en el campo **Código de barras** (o escríbalo). Cada código solo puede pertenecer a un producto; si intenta repetirlo, el sistema lo rechaza. El POS lo usa para agregar el producto automáticamente al escanearlo.
- **Editar**: cambia precio o datos. Queda registrado en la auditoría con el valor anterior y el nuevo.
- **Eliminar**: solo si no tiene ventas asociadas; en caso contrario, desactívelo.
- **Categorías**: cree/edite las familias (Panes, Tortas, Bebidas, …) y su color.
- **Acceso rápido**: marque los productos que aparecen como botones grandes en el POS.

---

## 6. Moneda y tasa de cambio

Menú **Moneda**.

1. **Tasa del día**: escriba cuántos Bs equivalen a 1 USD y guarde.
2. La tasa se guarda con la fecha; las ventas del día usan esa tasa.
3. Cada venta conserva la tasa con la que se cobró (aunque luego cambie), para que los reportes históricos sean exactos.
4. Los precios del catálogo están en **USD**; el sistema calcula los Bs al momento de cobrar.

> Actualice la tasa al inicio de cada jornada. Si el BCV publica una tasa nueva a media mañana, cámbiela: las ventas siguientes usarán la nueva y las anteriores mantienen la suya.

### IVA de los precios

En **Configuración → General** existe la opción **Los precios incluyen IVA**:

- **Sí (precio final al publico)**: el precio del catálogo es lo que paga el cliente. Es la opción normal de la panadería: un producto de $10 se cobra en $10 y el IVA se desglosa internamente.
- **No (el IVA se suma al cobrar)**: al total se le suma el 16 %. Un producto de $10 se cobra en $11,60.

> Si cambia esta opción, los totales cambian de inmediato. En las cajas que estén abiertas recargue con **Ctrl + F5** antes de vender; de lo contrario la caja puede mostrar un total distinto al del servidor y el cobro será rechazado.

---

## 7. Reportes

> El menú **Dashboard** y el módulo **Reportes** solo aparecen cuando se inicia sesión con el usuario administrador. Las cuentas de caja no tienen acceso.

Menú **Reportes**:

| Reporte | Contenido |
|---|---|
| Ventas del período | Totales, cantidad de facturas, ticket promedio, detalle por día |
| Ventas por producto | Unidades y monto por producto |
| Formas de pago | Cuánto entró por efectivo, tarjeta, pago móvil… |
| Inventario | Stock, costo, valor a venta y alertas |
| Cierre del día | Resumen imprimible con totales y arqueo |

- Elija el rango de fechas y pulse **Exportar PDF** o **Exportar Excel**.
- Los archivos se descargan a la carpeta *Descargas* de la caja.
- El **cierre del día** se puede imprimir en PDF y adjuntar al cierre de caja.

---

## 8. Cerrar la caja (fin del turno)

1. Menú **Caja** → **Cerrar caja**.
2. Cuente el efectivo real (USD y Bs) y escríbalo.
3. El sistema muestra:
   - Ventas del turno por método de pago.
   - Efectivo esperado vs. contado → **diferencia**.
4. Registre una observación si hay diferencia y confirme el cierre.
5. Exporte el **cierre del día** en PDF para el administrador.

---

## 9. Usuarios (solo administrador)

Menú **Configuración → Usuarios**:

- **Nuevo usuario**: login, nombre, contraseña, rol y PIN de anulación opcional.
- **Editar**: cambiar nombre, rol, contraseña o PIN.
- **Desactivar**: el usuario no puede volver a entrar, pero sus ventas históricas se conservan.
- Siempre debe quedar al menos un administrador activo.

Recomendaciones:
- Un usuario por cajero (no compartir claves).
- El PIN de anulación solo lo conoce el administrador.
- Cambie `admin123` el primer día.

---

## 10. Preguntas frecuentes

**¿Puedo vender si se cae Internet?**
Sí. El sistema funciona en red local; no necesita Internet. Solo la actualización manual de la tasa requiere que alguien la consulte.

**¿Qué pasa si se va la luz en el servidor?**
Al reiniciar, SQLite recupera la base con el registro WAL. Las ventas confirmadas antes del corte se conservan. Se recomienda UPS.

**¿Puedo abrir el sistema desde mi teléfono?**
Sí, con la app Expo (documento 07) o el navegador del teléfono en `http://IP:4000`.

**¿Cómo sé qué cajero hizo una venta?**
Cada factura guarda el usuario y la terminal. Se ven en **Ventas** y en la auditoría.

**Se equivocó el precio de un producto.**
El administrador lo corrige en **Productos**; el cambio aplica a las ventas siguientes, no a las ya emitidas.

**No imprime el ticket.**
Revise que la impresora esté encendida, con papel, y que sea la predeterminada de Windows. Ver documento 04.
