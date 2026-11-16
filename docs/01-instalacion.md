# 01 · Instalación en la panadería

Guía para dejar el sistema funcionando en **3 equipos**: 1 servidor y 2 cajas.

> También funciona con **2 equipos**: una PC como servidor + caja 1, y otra PC como caja 2.
> Para una lista de trabajo rápida con los datos reales de la instalación actual, ver [08-puesta-en-marcha-panaderia.md](08-puesta-en-marcha-panaderia.md).

---

## 1. Antes de empezar

| Equipo | Función | Requisitos |
|---|---|---|
| PC 1 | Servidor: base de datos + API + interfaz web | Windows 10/11, 8 GB RAM, disco SSD, cable de red |
| PC 2 | Caja 1: solo navegador | Cualquier PC con Chrome/Edge actualizado |
| PC 3 | Caja 2: solo navegador | Cualquier PC con Chrome/Edge actualizado |

Recomendado: switch Gigabit, cables UTP cat 5e/6 y un **UPS** para el servidor (evita corrupción de la base ante cortes eléctricos).

---

## 2. Instalar Node.js (solo en el servidor)

1. Descargue **Node.js LTS 20 o 22** desde <https://nodejs.org>.
2. Instale con las opciones por defecto (marca "Add to PATH").
3. Verifique en PowerShell:

```powershell
node -v
npm -v
```

> Las cajas **no** necesitan Node.js.

---

## 3. Copiar el proyecto

Copie la carpeta `panaderia-pos` al servidor, por ejemplo:

```
C:\panaderia-pos
```

Evite rutas con acentos o espacios (facilita el arranque automático).

---

## 4. Instalar dependencias y configurar

```powershell
cd C:\panaderia-pos
npm install
npm run install:all
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Ajuste como mínimo:

```env
PORT=4000
HOST=0.0.0.0
DB_PATH=./data/panaderia.db
JWT_SECRET=una-cadena-larga-y-aleatoria-de-al-menos-40-caracteres
TASA_CAMBIO_INICIAL=36.50
TZ_APP=America/Caracas
```

Para generar un secreto:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

---

## 5. Compilar y arrancar

```powershell
npm run build
npm start
```

Debe ver:

```
[SEED] Usuarios creados: admin/admin123 | caja1/caja123 | caja2/caja123 (PIN anulacion: 1234)
[SEED] 23 productos de panaderia cargados
[WEB] Frontend servido desde C:\panaderia-pos\frontend\dist
[OK] Base de datos: C:\panaderia-pos\backend\data\panaderia.db
[OK] Moneda base: USD | Moneda de cobro: VES | Tasa: 1 USD = 36.5 Bs.
```

> Las líneas `[SEED]` solo aparecen la primera vez, cuando la base está vacía.

Pruebas rápidas en el servidor:

```powershell
curl http://localhost:4000/api/salud
curl http://localhost:4000/api/ping
```

Abra <http://localhost:4000> e inicie sesión con `admin` / `admin123`.

---

## 6. IP fija del servidor

La IP no debe cambiar nunca (las cajas la tienen guardada).

### Opción A — Reserva DHCP en el router (recomendada)
En el router, asigne siempre la misma IP al servidor por su dirección MAC.

### Opción B — IP fija en Windows
1. `Win + R` → `ncpa.cpl`
2. Clic derecho en la tarjeta de red → **Propiedades** → **Protocolo de Internet versión 4 (TCP/IPv4)** → **Propiedades**
3. Usar: IP `192.168.1.10`, máscara `255.255.255.0`, puerta de enlace `192.168.1.1`, DNS `1.1.1.1` / `8.8.8.8`.

Verifique:

```powershell
ipconfig
```

---

## 7. Abrir el puerto en el firewall (Windows)

```powershell
New-NetFirewallRule -DisplayName "Panaderia POS 4000" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private
```

Si el servidor está en red "Pública", cambie el perfil de red a **Privada** en Configuración → Red.

Compruebe desde una caja:

```powershell
curl http://192.168.1.10:4000/api/ping
```

Si responde `{"ok":true,"pong":true,...}` la red está lista.

---

## 8. Configurar las cajas (PC 2 y PC 3)

1. Abra Chrome/Edge.
2. Vaya a `http://192.168.1.10:4000`.
3. En el login, seleccione la terminal en el desplegable: **Caja 1** o **Caja 2**. El usuario se completa solo (`caja1` o `caja2`); escriba la contraseña de esa caja.
4. Cree un acceso directo en el escritorio:

   **Chrome** → menú ⋮ → *Guardar y compartir* → *Crear acceso directo…*
   Marque "Abrir como ventana" para que se vea como una aplicación.
5. Fije la pestaña para que abra siempre en modo kiosco (opcional):

   ```powershell
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://192.168.1.10:4000 --start-fullscreen
   ```

6. En **Configuración → Impresoras**, registre la impresora de esa caja.

---

## 9. Arranque automático del servidor

### Opción A — Programador de tareas (sin instalar nada)

1. Abra **Programador de tareas** → *Crear tarea básica*.
2. Nombre: `Panaderia POS`.
3. Desencadenador: **Al iniciar el equipo**.
4. Acción: *Iniciar un programa*.
   - Programa: `C:\Program Files\nodejs\node.exe`
   - Argumentos: `dist\index.js`
   - Iniciar en: `C:\panaderia-pos\backend`
5. Marque "Ejecutar con los privilegios más altos" y "Ejecutar aunque el usuario no haya iniciado sesión".

### Opción B — PM2 (reinicio si se cae)

```powershell
npm install -g pm2 pm2-windows-startup
cd C:\panaderia-pos\backend
pm2 start dist/index.js --name panaderia-pos
pm2 save
pm2-startup install
```

Logs: `pm2 logs panaderia-pos`.

---

## 10. Checklist de puesta en marcha

- [ ] `npm run build` sin errores.
- [ ] `/api/salud` responde en el servidor.
- [ ] `/api/ping` responde desde las 2 cajas.
- [ ] Login funciona en las 3 PCs.
- [ ] Se registra una venta en cada caja y aparece en las otras (pantalla de Ventas).
- [ ] El stock baja en las 3 PCs tras la venta.
- [ ] Ticket de prueba impreso en 58 u 80 mm.
- [ ] Contraseñas de `admin`/`cajero` cambiadas.
- [ ] PIN de anulación configurado.
- [ ] Tasa del día cargada en **Moneda**.
- [ ] Respaldo automático programado (ver documento 03).

---

## 11. Problemas frecuentes

| Síntoma | Causa probable | Solución |
|---|---|---|
| Las cajas no abren la página | Firewall o IP equivocada | Regla de firewall del paso 7; `ipconfig` en el servidor |
| `EADDRINUSE` al arrancar | El puerto 4000 ya está ocupado | `netstat -ano \| findstr :4000` y cierre el proceso |
| `better-sqlite3` no instala | Falta compilador de C++ | Instale Visual Studio Build Tools (C++) y repita `npm run install:all` |
| Error `SQLITE_BUSY` | Demasiadas escrituras simultáneas | Ya existe reintento; verifique que el servidor tenga disco sano |
| "Sesión expirada" a mitad del día | Token de 12 h | Vuelva a iniciar sesión; ajuste `JWT_EXPIRES` si lo necesita |
| La caja ve datos viejos | SSE bloqueado por proxy | Recargue; el sistema también refresca al operar |

Para detener el servidor: `Ctrl + C` en la consola, o `pm2 stop panaderia-pos`.
