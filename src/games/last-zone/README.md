# Última Zona — módulo de juego 3D

Este directorio contiene el juego 3D **Última Zona** de Cut-real 2. Está separado de los componentes de chat y de la zona de inteligencia artificial para que pueda desarrollarse de forma independiente.

## Punto de entrada

- `index.ts`: export público del juego.
- `LastZoneGame.tsx`: componente React y ciclo de vida del juego.
- `last-zone.css`: estilos exclusivos de la interfaz del juego.

## Integración con la web

- `ChatView.tsx` solo importa `LastZoneGame` desde este módulo y lo monta dentro de la zona de juegos.
- No cambiar el contrato `LastZoneGame({ onExit })` sin actualizar el punto de integración.
- El botón de salida debe seguir llamando a `onExit` para regresar al chat/zona de juegos.
- Los estilos se importan desde el propio módulo; no volver a copiar reglas `.lastzone-*` a `src/styles.css`.

## Límites de propiedad

El trabajo de mundo 3D debe mantenerse dentro de `src/games/last-zone/` y, si hacen falta recursos estáticos, dentro de `public/games/last-zone/`.

No modificar como parte del trabajo 3D:
- `src/store/`, `src/lib/` ni la autenticación global.
- Componentes de chat, modelos, prompts o la zona de IA.
- Esquema o políticas de Supabase sin una migración separada y justificada.
- El enrutamiento global o el proceso de publicación.

## Validación requerida antes de integrar cambios

1. `npm run typecheck`
2. `npm test`
3. `npm run build`
4. Probar la entrada desde Zona de juegos, inicio de partida, pantalla completa, pausa y salida al chat.
5. Revisar que el resto de Cut-real 2 siga cargando.

## Nota técnica

El juego todavía contiene parte importante de la lógica de escena dentro de `LastZoneGame.tsx`. Este primer aislamiento establece una frontera clara sin reescribir la simulación ni alterar su comportamiento. Las futuras divisiones de motor, mundo, entidades, controles, audio y HUD deben hacerse en cambios pequeños y comprobables.
