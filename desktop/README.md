# Cut-real 2 Desktop

Cut-real 2 Desktop es la aplicación Windows que incorpora un navegador Chromium real mediante Electron `WebContentsView`. La web actual sigue siendo la interfaz principal y conserva Supabase Auth; el contenido externo se carga en un proceso web aislado, no en un iframe.

## Requisitos

- Windows 10/11 x64
- Node.js 22 o superior
- Cuenta activa de Cut-real 2

## Desarrollo

Desde esta carpeta:

```powershell
npm install
npm start
```

Para apuntar a una instancia local de Vite:

```powershell
$env:CUTREAL_APP_URL = "http://localhost:5173/"
npm start
```

## Instalador

```powershell
npm install
npm run dist
```

El instalador NSIS aparece en `release/`.

## Privacidad y límites

- El modo privado usa una partición de sesión en memoria; las cookies y el almacenamiento de sitios no persisten al cerrar la aplicación.
- El modo persistente usa una partición separada para que el usuario pueda conservar sesiones de sitios.
- El filtro inicial bloquea una lista pequeña de hosts conocidos de anuncios/analítica. No es un bloqueador universal; la lista requiere mantenimiento.
- Los permisos de cámara, micrófono, ubicación y notificaciones se deniegan por defecto.
- Las descargas solicitan una ubicación antes de guardar.
- El navegador no incluye una VPN. Para cambiar la IP de salida se requiere una VPN real a nivel de sistema o un servicio de túnel dedicado.
- El buscador de Cut-real presenta su propia interfaz y lógica, y consulta un índice externo independiente (Brave Search API). Crear un índice web propio de escala general requiere rastreador, colas, almacenamiento, deduplicación, políticas robots.txt, ranking y operación continua; no se simula ese índice.
- El contenido de terceros puede seguir ejecutando código web y los filtros no garantizan protección total contra malware o phishing.
