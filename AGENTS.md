# PIXEL ARCADE — Guía para agentes

## Rápido

- Aplicación vanilla JS + Canvas, sin bundler, tests ni linter. Servidor Express con SQLite en `node:sqlite`.
- Ejecutar: `npm.cmd install`, `npm.cmd start`. Para LAN con cámara: `npm.cmd run start:https`.
- En PowerShell usar `npm.cmd` porque `npm.ps1` puede estar bloqueado por la política de ejecución.
- El servidor escucha en `0.0.0.0`. HTTP en `:3000`; HTTPS autofirmado en `:3443` con `--https`.
- Las cámaras exigen contexto seguro: `localhost` puede usar HTTP; otros dispositivos necesitan `https://<IP>:3443` y aceptar el certificado.
- Revisar salud solvando `GET /api/health`.

## Mapa

| Ruta | Responsabilidad |
|---|---|
| `server.js` | API REST (`/api/players`, `/api/scores`, `/api/ranking`, `/api/records`, `/api/export.csv`), SQLite, estáticos y HTTPS opcional |
| `public/index.html` | Registro, home, ranking, overlays de juegos y modal de cámara |
| `public/js/app.js` | Sesión, navegación, modal de permiso, inicio/cierre de juegos y `game over` |
| `public/js/camera.js` | Único dueño de `getUserMedia`, MediaPipe, vista previa y detención del stream |
| `public/js/voice.js` | Único dueño del micrófono: reconocimiento de la palabra «AVANZA» con la Web Speech API (escucha continua, deduplicación y enfriamiento) |
| `public/assets/sounds/` | Audios de referencia legados (vaca, oveja, pato); ya no se usan ni se referencian |
| `public/js/fruit-slash.js` | Juego de dedos; expone `init/start/stop/setPaused/togglePause/isPaused` |
| `public/js/space-nose.js` | Juego de nariz; expone la misma interfaz que `FruitSlash` |
| `public/js/animal-crossing.js` | Juego de voz «AVANZA»; misma interfaz + `open/restart/onGameOver` |
| `public/js/api.js`, `ranking.js`, `audio.js` | Cliente REST, ranking/récords, música y efectos |
| `public/assets/` | Arte runtime seleccionado |
| `public/models/`, `public/vendor/tasks-vision/` | Modelos y runtime MediaPipe locales |
| `data/pixel-arcade.db` | Ranking persistente; no copiar, mover ni borrar sin autorización expresa |

## Reglas clave

- El orden de `<script>` en `index.html` es intencional: no reorganizar sin revisar dependencias. `app.js` va último.
- No sustituir MediaPipe ni los modelos locales por CDN.
- La cámara es obligatoria en Fruit Slash y Space Nose; el micrófono es obligatorio en Animal Crossing. No agregar controles alternativos de mouse o teclado.
- Animal Crossing se controla **solo con la palabra «AVANZA»** (Web Speech API). La gallina da un paso por comando; no reintroducir clasificadores de sonidos, selector de animales ni audios de entrenamiento.
- La voz exige Chrome/Edge, contexto seguro (`localhost` o HTTPS) e internet; en navegadores sin `SpeechRecognition` debe mostrarse un error claro y no dejar jugar.
- No grabar, almacenar ni transmitir frames; `camera.js` y `voice.js` son los únicos lugares que manipulan los streams y deben detenerlos al salir o al `game over`.
- El flujo de cada juego es fijo: modal de permiso → calibración obligatoria → partida.
- `app.js` orquesta `CameraSys`, `Voice`, `FruitSlash`, `SpaceNose` y `AnimalCrossing`; no duplicar ese flujo dentro de los juegos.
- Los `game` válidos en la API son `fruit-slash`, `space-nose` y `animal-crossing`; `animal-crossing` acepta además `animal` (`chicken`, `cow`, `sheep`, `duck`). La tabla `scores` tiene CHECK sobre esos valores: cambiar la lista exige migración en `server.js`.
- El registro usa solo `nombre` (nombre completo, sin campo de curso). El backend conserva `curso` como opcional legado y los nombres se reutilizan sin distinguir mayúsculas/minúsculas.
- No ejecutar migraciones ni edición manual en SQLite. La migración de `space-pixel` a `space-nose` es automática al iniciar `server.js`.
- Los sprites se cargan asíncronos y deben usar respaldo cuando algún asset no exista. Conservar ese patrón al agregar arte.
- Los packs raíz (`Foozle_*`, `spaceships*`, `factory-work/`, `fruits*`, `bomb_pack/`, etc.) son fuentes de arte; no buscar exhaustivamente en ellos ni en `node_modules/`.
- El README puede estar desactualizado en registro, objetivos de calibración y flujo. Ante conflictos, servidor y código de `public/js/` son la fuente de verdad.
- No hay comando de tests, lint, build ni typecheck. Usar `node --check` sobre `server.js` y los JS modificados, y verificar la consola del navegador.
- En este entorno el navegador embebido puede denegar la cámara: eso valida el estado de error, pero no prueba tracking; usar respuestas de la consola, `drawImage` o píxeles del canvas si se necesita verificar render/lógica.

## Datos y deploy

- La base SQLite se crea en `data/` y está ignorada por git. Borrarla elimina el ranking.
- El servidor imprime las IPs LAN efectivas y separa adaptadores virtuales.
- Al modificar JS/CSS, incrementar todos los `?v=…` de assets en `public/index.html` para evitar caché viejo.
- La API es la única vía de lectura/escritura de puntajes; los clientes no deben escribir la base directamente.
