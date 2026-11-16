# 07 · App móvil (React Native + Expo)

Aplicación complementaria para **tablet o celular** en la misma red WiFi. No reemplaza a las cajas: sirve para vender en mostrador, consultar stock o ver el resumen del día.

Código en `mobile/`.

---

## 1. Requisitos

- Node.js 20+ en el equipo donde se ejecuta Expo (puede ser el servidor o una laptop).
- App **Expo Go** actualizada en la tablet (Android/iOS) desde la tienda. El proyecto usa **Expo SDK 58**, que es el que soporta la versión vigente de Expo Go.
- Tablet/celular conectado al **mismo WiFi/LAN** que el servidor.

---

## 2. Configurar la IP del servidor

Edite `mobile/app.json`:

```json
"extra": { "apiUrl": "http://192.168.1.10:4000/api" }
```

O cree `mobile/.env` (tiene prioridad):

```env
EXPO_PUBLIC_API_URL=http://192.168.1.10:4000/api
```

> Debe ser la IP del servidor, no `localhost`: en el teléfono, `localhost` es el propio teléfono.

---

## 3. Ejecutar

```powershell
cd C:\panaderia-pos\mobile
npm install
npx expo start
```

> Verificación opcional: `npm run typecheck` y `npx expo-doctor` deben terminar sin errores.

- Aparece un código QR en la consola.
- En la tablet: abra **Expo Go** y escanee el QR (Android) o use la cámara (iOS).
- La app carga en modo landscape.

Si Expo no encuentra el equipo, use el modo túnel:

```powershell
npx expo start --tunnel
```

---

## 4. Pantallas

| Pantalla | Qué permite |
|---|---|
| **Login** | Usuario y contraseña del sistema; el token queda guardado en el dispositivo |
| **Vender** | Buscar productos, armar el ticket, cobrar en efectivo/tarjeta/pago móvil con vuelto en Bs |
| **Inventario** | Stock en tiempo real, filtro de stock bajo, valor a venta, marca y proveedor |
| **Resumen** | Ventas del día/semana/mes, ticket promedio, alertas y productos más vendidos |

La tasa se toma de `/api/moneda/estado` al iniciar sesión y al abrir cada pantalla.

---

## 5. Generar un APK (opcional)

Para instalar la app sin Expo Go:

```powershell
npm install -g eas-cli
cd C:\panaderia-pos\mobile
eas login
eas build -p android --profile preview
```

Cree antes `eas.json`:

```json
{
  "build": {
    "preview": {
      "android": { "buildType": "apk" }
    }
  }
}
```

El APK se descarga desde el panel de Expo; instálelo en la tablet permitiendo "orígenes desconocidos".

Alternativa sin cuenta Expo:

```powershell
npx expo run:android
```

(requiere Android Studio y un dispositivo conectado por USB).

---

## 6. Problemas frecuentes

| Síntoma | Solución |
|---|---|
| "Network request failed" | IP incorrecta, firewall o tablet en otra red. Pruebe `http://IP:4000/api/ping` en el navegador del teléfono |
| La app abre pero no carga datos | Token vencido: cierre sesión y vuelva a entrar |
| El QR no conecta | Use `npx expo start --tunnel` o conecte el equipo y la tablet al mismo WiFi |
| Teclado tapa el campo | La pantalla de login usa `KeyboardAvoidingView`; en tablets gire a horizontal |
| Los precios no coinciden con la caja | Actualice la tasa en el servidor y vuelva a abrir la pantalla |

---

## 7. Estructura del código móvil

```
mobile/
├── App.tsx                     # Navegación por pestañas y sesión
├── app.json                    # Configuración de Expo (incluye apiUrl)
├── src/
│   ├── api.ts                  # Cliente HTTP + almacenamiento del token
│   ├── theme.ts                # Colores y formato de moneda
│   └── screens/
│       ├── LoginScreen.tsx
│       ├── PosScreen.tsx       # Venta táctil con cobro y vuelto
│       ├── InventarioScreen.tsx
│       └── DashboardScreen.tsx
└── package.json
```
