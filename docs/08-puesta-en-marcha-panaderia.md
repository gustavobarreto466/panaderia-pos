# 08 · Puesta en marcha en la panadería

Guía rápida para pasar el sistema de la PC actual a las computadoras de la panadería.
La instalación detallada sigue estando en [01-instalacion.md](01-instalacion.md); este documento es la lista de trabajo para tu caso real.

---

## 1. Situación actual verificada

| Dato | Valor actual |
|---|---|
| PC servidor | `DESKTOP-SJQO21F` (Windows 11 Pro, 64 bits) |
| Node.js | `v22.22.2` |
| Proyecto | `C:\Users\Usuario\panaderia-pos` |
| Base de datos | `backend\data\panaderia.db` |
| IP actual | `192.168.0.158` (asignada por DHCP) |
| Puerto | `4000` |
| Firewall | Regla `pos panaderia` activa, TCP 4000 |
| Prueba LAN | `http://192.168.0.158:4000/api/ping` responde `ok` |
| Modo actual | Desarrollo (`npm run dev`) |

> **Importante:** para la panadería se debe usar el modo producción (`npm start`), no `npm run dev`.
> La guía 01 usa `192.168.1.10` solo como ejemplo. En tu red actual el servidor es `192.168.0.158`.

---

## 2. Esquema para dos computadoras

```
Router / switch
   │
   ├── PC 1 · SERVIDOR + CAJA 1
   │      Node + SQLite + frontend + navegador
   │      IP reservada: 192.168.0.158
   │      http://192.168.0.158:4000
   │      Terminal: CAJA-01
   │
   └── PC 2 · CAJA 2 (solo navegador)
          Terminal: CAJA-02
```

Sí se puede usar una PC como servidor y caja al mismo tiempo. El servidor corre en segundo plano y el navegador se usa para cobrar; no hay conflicto.

- La **PC 1** hace dos trabajos: atiende la red y además cobra como caja 1.
- La **PC 2** solo necesita Chrome/Edge y la dirección `http://192.168.0.158:4000`.
- La PC 1 debe ser la más estable: por cable, con UPS y sin suspensión.
- La IP del servidor no debe cambiar. Resérvala en el router por dirección MAC.
- Todas las PCs deben estar en la misma red. No uses la red de invitados ni actives el aislamiento de clientes del router.
- Si la PC 1 se apaga, se reinicia o entra en suspensión, la caja 2 pierde conexión.
- Lo ideal es que cada caja tenga su propia impresora y su propio escáner. Si comparten una impresora, debe configurarse como impresora compartida de Windows o como impresora de red.

---

## 3. Si esta PC será el servidor y la caja 1

### 3.1 Detener el modo desarrollo

En la ventana donde está corriendo `npm run dev`, presiona `Ctrl + C`.
Si el puerto queda ocupado:

```powershell
netstat -ano | findstr :4000
taskkill /PID <PID> /F
```

### 3.2 Mover el proyecto a una ruta simple (recomendado)

Con el servidor detenido:

```powershell
Move-Item C:\Users\Usuario\panaderia-pos C:\panaderia-pos
```

Si prefieres dejarlo donde está, usa esa misma ruta en todos los comandos.
Para el arranque automático es más cómodo `C:\panaderia-pos`.

### 3.3 Red y IP fija

1. Cambia la red a **Privada** (Panel de control → Redes → Propiedades → Perfil de red).
   También puedes hacerlo en PowerShell como administrador:

```powershell
Set-NetConnectionProfile -InterfaceAlias "Ethernet 3" -NetworkCategory Private
```

2. En el router, crea una **reserva DHCP** para la MAC de esta PC con la IP `192.168.0.158`.
   Si no puedes reservarla, configura IP fija en Windows con la puerta de enlace y DNS que te muestre `ipconfig`.

3. Verifica que el firewall siga permitiendo el puerto 4000:

```powershell
Get-NetFirewallRule -DisplayName "*panaderia*"
```

Si no existe la regla:

```powershell
New-NetFirewallRule -DisplayName "Panaderia POS 4000" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private
```

### 3.4 Compilar y arrancar en producción

```powershell
cd C:\panaderia-pos
npm run build
npm start
```

También puedes usar el script incluido:

```powershell
.\iniciar-servidor.bat
```

Debe quedar escuchando en `http://localhost:4000` y en `http://192.168.0.158:4000`.

Prueba rápida:

```powershell
curl http://localhost:4000/api/salud
curl http://192.168.0.158:4000/api/ping
```

### 3.5 Arranque automático

La tarea debe ejecutarse **al iniciar el equipo**, no al iniciar sesión. Así el servidor arranca aunque nadie haya entrado a Windows.

#### Opción rápida: script incluido

1. Copia el proyecto a `C:\panaderia-pos`.
2. Instala dependencias y compila:

```powershell
cd C:\panaderia-pos
npm install
npm run install:all
npm run build
```

3. Abre **PowerShell como administrador**.
4. Ejecuta:

```powershell
cd C:\panaderia-pos
powershell -ExecutionPolicy Bypass -File .\configurar-arranque-automatico.ps1
```

El script crea la tarea `Panaderia POS` con:

- `node.exe` como programa.
- `dist\index.js` como argumento.
- `C:\panaderia-pos\backend` como carpeta de inicio.
- Usuario `SYSTEM` y privilegios altos.
- Inicio al arrancar el equipo, con 30 segundos de espera.
- Reinicio automático si falla, hasta 3 veces.

#### Opción manual: Programador de tareas

1. Abre **Programador de tareas** con `Win + R` → `taskschd.msc`.
2. Usa **Crear tarea** (no “Crear tarea básica”) para tener todas las opciones.
3. Pestaña **General**:
   - Nombre: `Panaderia POS`.
   - Usuario: `SYSTEM`.
   - Marca **Ejecutar con los privilegios más altos**.
4. Pestaña **Desencadenadores** → **Nuevo**:
   - Iniciar la tarea: **Al iniciar el equipo**.
   - Retrasar la tarea durante: **30 segundos**.
5. Pestaña **Acciones** → **Nuevo**:
   - Acción: **Iniciar un programa**.
   - Programa: `C:\Program Files\nodejs\node.exe`.
   - Argumentos: `dist\index.js`.
   - Iniciar en: `C:\panaderia-pos\backend`.
6. Pestaña **Condiciones**:
   - Desmarca **Iniciar la tarea solo si el equipo está conectado a la corriente alterna**.
   - Desmarca **Detener si el equipo cambia a energía de batería**.
7. Pestaña **Configuración**:
   - Marca **Permitir que la tarea se ejecute a petición**.
   - Marca **Si la tarea falla, reiniciarla cada 1 minuto, hasta 3 veces**.
   - Desmarca **Detener la tarea si se ejecuta durante más de…**.
   - En “Si la tarea ya se está ejecutando”, elige **No iniciar una nueva instancia**.
8. Guarda la tarea.

> El campo **Iniciar en** es obligatorio. Si queda vacío, el sistema busca `.env` y la base de datos en la carpeta equivocada.
>
> Si prefieres usar una cuenta de administrador en vez de `SYSTEM`, marca **Ejecutar aunque el usuario no haya iniciado sesión** y escribe la contraseña. Si cambias la contraseña de esa cuenta, actualiza la tarea.

#### Probar la tarea

1. Detén cualquier servidor manual que esté usando el puerto 4000.
2. En el Programador de tareas, busca `Panaderia POS`, clic derecho → **Ejecutar**.
3. Verifica en el servidor:

```powershell
curl http://localhost:4000/api/salud
```

4. Verifica desde la caja 2:

```powershell
curl http://192.168.0.158:4000/api/ping
```

5. Reinicia la PC servidor y comprueba que el sistema responde **sin iniciar sesión en Windows**.

La tarea solo arranca el servidor; no abre el navegador. En la PC 1, abre el acceso directo **“Panadería POS”** cuando vayas a cobrar.

#### Si algo falla

- Revisa el estado de la tarea:

```powershell
Get-ScheduledTask -TaskName "Panaderia POS" | Get-ScheduledTaskInfo
```

- Ejecuta el servidor manualmente para ver el error:

```powershell
cd C:\panaderia-pos\backend
node dist\index.js
```

- Si aparece `EADDRINUSE`, ya hay otro proceso usando el puerto 4000.
- Revisa el log: `C:\panaderia-pos\backend\logs\servidor.log`.
- Para eliminar la tarea:

```powershell
Unregister-ScheduledTask -TaskName "Panaderia POS" -Confirm:$false
```

### 3.6 Energía y estabilidad

En el servidor:

- Plan de energía: **Alto rendimiento**.
- Suspensión: **Nunca**.
- Hibernación: **Nunca**.
- Apagar disco duro: **Nunca**.
- Monitor: puede apagarse a los 10–15 minutos.

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change disk-timeout-ac 0
powercfg /change monitor-timeout-ac 15
```

Recomendado: UPS para el servidor y el router/switch, para evitar cortes bruscos durante una venta.

### 3.7 Respaldo automático

El respaldo en caliente no necesita detener el sistema. La forma más simple es
dejarlo al sistema: **Configuración → RESPALDOS** (solo admin) crea una copia
automática cada 3 días a las 08:00, sin intervención del cajero.

También hay un script manual:

```powershell
cd C:\panaderia-pos
.\respaldar-base.ps1
```

Por defecto guarda en `C:\respaldos` y conserva los últimos 30 archivos.
Para usar un disco externo:

```powershell
.\respaldar-base.ps1 -Destino "E:\respaldos-panaderia"
```

Copia la carpeta de respaldos a un disco externo o a la nube al menos una vez por semana.

El panel **Configuración → RESPALDOS** (solo admin) permite además crear un respaldo
al momento (**RESPALDAR AHORA**), ver la lista con fecha y tamaño, y descargar
cualquiera de ellos. La programación se ajusta en `backend\.env` con `BACKUP_DIR`,
`BACKUP_RETENCION`, `BACKUP_AUTO`, `BACKUP_DIAS` y `BACKUP_HORA`.

---

## 4. Si otra PC será el servidor y la caja 1

### 4.1 Respaldar la base actual en caliente

En la PC actual:

```powershell
cd C:\Users\Usuario\panaderia-pos\backend
node -e "const D=require('better-sqlite3');const d=new D('data/panaderia.db',{readonly:true});d.backup('C:/Users/Usuario/Desktop/panaderia.db').then(()=>{console.log('ok');process.exit(0)})"
```

Ese archivo `panaderia.db` del escritorio es el que contiene productos, ventas, usuarios y configuración.

### 4.2 Copiar el proyecto

Copia la carpeta completa `panaderia-pos` a la nueva PC, por ejemplo a `C:\panaderia-pos`.

- Si la nueva PC tiene internet: puedes copiar sin `node_modules` y luego ejecutar `npm run install:all`.
- Si no tiene internet: copia también `node_modules`, `backend\dist` y `frontend\dist`, e instala **la misma versión de Node.js 22** (Windows 64 bits).

### 4.3 Instalar Node.js

Instala **Node.js LTS 22** desde <https://nodejs.org> con la opción **Add to PATH**.
Verifica:

```powershell
node -v
npm -v
```

### 4.4 Restaurar la base de datos

Con el servidor detenido y sin ningún proceso Node usando la base:

```powershell
# Cambia esta ruta por donde copiaste el respaldo (USB, escritorio, etc.)
$respaldo = "D:\panaderia.db"
Copy-Item $respaldo C:\panaderia-pos\backend\data\panaderia.db
```

Si existen `panaderia.db-wal` o `panaderia.db-shm` de una instalación nueva, bórralos antes de copiar el respaldo.

### 4.5 Configurar `.env`

```powershell
cd C:\panaderia-pos
Copy-Item backend\.env.example backend\.env
notepad backend\.env
```

Ajusta como mínimo:

```env
PORT=4000
HOST=0.0.0.0
DB_PATH=./data/panaderia.db
JWT_SECRET=una-cadena-larga-y-aleatoria-de-al-menos-40-caracteres
TASA_CAMBIO_INICIAL=36.50
TZ_APP=America/Caracas
```

Genera un secreto nuevo:

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4.6 Instalar, compilar y arrancar

```powershell
cd C:\panaderia-pos
npm install
npm run install:all
npm run build
npm start
```

Si no copiaste `node_modules`, `npm run install:all` debe tener internet.
Si `better-sqlite3` falla, instala **Visual Studio Build Tools con C++** o usa la misma versión de Node y copia `node_modules` desde la PC actual.

### 4.7 Firewall e IP

```powershell
New-NetFirewallRule -DisplayName "Panaderia POS 4000" -Direction Inbound -Protocol TCP -LocalPort 4000 -Action Allow -Profile Private
```

Reserva la IP del nuevo servidor en el router y actualiza los accesos directos de las cajas.

---

## 5. Configurar las PCs de caja

> En la **PC 1 (servidor + caja 1)**, primero debe estar arrancado el servidor y luego se abre el acceso directo para cobrar.
> La **PC 2 (caja 2)** solo necesita el navegador.

### 5.1 Acceso directo

1. Abre Chrome o Edge.
2. Ve a `http://192.168.0.158:4000`.
3. Chrome: menú **⋮** → **Guardar y compartir** → **Crear acceso directo**.
4. Marca **Abrir como ventana** para que se vea como una aplicación.
5. Arrastra el acceso directo a la barra de tareas.

También puedes abrirlo en modo aplicación:

```powershell
"C:\Program Files\Google\Chrome\Application\chrome.exe" --app=http://192.168.0.158:4000
```

### 5.2 Impresora

1. Instala el driver de la impresora térmica en esa caja.
2. Configura papel **58 mm** (o 80 mm si es el caso).
3. En el sistema: **Configuración → Negocio y ticket** → selecciona el ancho correcto.
4. Imprime un ticket de prueba y ajusta en el diálogo de impresión:
   - Papel: 58 mm.
   - Márgenes: ninguno.
   - Escala: 100 %.
5. Permite las ventanas emergentes del sitio `http://192.168.0.158:4000` para que el ticket pueda abrirse.

### 5.3 Escáner de códigos

1. Configura el escáner en modo **teclado (keyboard wedge)**.
2. Añade el sufijo **Enter / CR**.
3. Asigna un código de barras a un producto de prueba.
4. En el POS, prueba el campo de escaneo o la tecla **F3**.
5. Si el producto no existe o está inactivo, el sistema muestra error y no lo agrega.

### 5.4 Navegador

- Usa Chrome o Edge actualizado.
- No uses el usuario `admin` en las cajas; crea un usuario por cajero.
- Deja la ventana del POS en pantalla completa o como aplicación.
- Desactiva el suspenso en las dos PCs (la pantalla puede apagarse, pero la PC no debe suspenderse). En la PC 1 es obligatorio: si se suspende, la caja 2 pierde conexión.

---

## 6. Seguridad y operación diaria

- Cambia las contraseñas por defecto `admin/admin123`, `caja1/caja123` y `caja2/caja123`.
- Cada caja inicia sesión con su cuenta: **Caja 1** = `caja1`, **Caja 2** = `caja2`. Deja `admin` solo para el dueño/encargado.
- Cambia el PIN de anulación.
- Actualiza la tasa de cambio al inicio del día.
- Revisa el estado de la caja y los reportes al cierre.
- Revisa que el respaldo automático esté al día y copia la carpeta a un disco externo o a la nube una vez por semana.
- Prueba una restauración de respaldo al menos una vez.
- Mantén el servidor con UPS y sin suspensión.
- Programa las actualizaciones de Windows fuera del horario de atención.

---

## 7. Checklist final

- [ ] El servidor arranca con `npm start` o con la tarea programada.
- [ ] `/api/salud` responde en el servidor.
- [ ] `/api/ping` responde desde las dos cajas.
- [ ] Las dos cajas abren `http://192.168.0.158:4000`.
- [ ] Cada caja inicia sesión con su propio usuario.
- [ ] Una venta hecha en la caja 1 se ve en la caja 2.
- [ ] El stock baja correctamente en las dos cajas.
- [ ] El ticket sale por la impresora de cada caja.
- [ ] El escáner agrega el producto al carrito.
- [ ] La tecla **5** abre el pago mixto.
- [ ] El cambio de tema claro/oscuro funciona en cada PC.
- [ ] La IP del servidor está reservada.
- [ ] El respaldo automático (cada 3 días, 08:00) está activo.
- [ ] Las contraseñas por defecto fueron cambiadas.

---

## 8. Comandos útiles

```powershell
# Arrancar en producción
cd C:\panaderia-pos
npm start

# Recompilar después de un cambio
npm run build

# Ver el puerto 4000
netstat -ano | findstr :4000

# Probar el servidor local
curl http://localhost:4000/api/salud

# Probar desde la red
curl http://192.168.0.158:4000/api/ping

# Respaldo en caliente
.\respaldar-base.ps1

# Ver la IP del servidor
ipconfig
```
