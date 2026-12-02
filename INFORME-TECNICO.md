# PIXEL ARCADE — Bases técnicas para el informe

Documento de referencia técnica del proyecto. Describe stack, arquitectura, módulos,
reglas de juego, algoritmos, API, base de datos, privacidad y despliegue.

> Estado del repositorio al generar este documento: 2 juegos activos (Fruit Slash y
> Space Nose), mascota Pixi, ranking persistente en SQLite. Los puntajes históricos del
> juego retirado «Animal Crossing» se conservan en la base pero no se muestran en la UI.

---

## 1. Resumen ejecutivo

PIXEL ARCADE es una plataforma web de minijuegos arcade controlados por cámara.
El jugador se registra con su nombre, elige un juego y controla la partida con el
**dedo índice** (Fruit Slash) o con la **nariz** (Space Nose). Los puntajes se guardan
en un servidor Express con SQLite y alimentan un ranking general y por juego.

| Aspecto | Definición |
|---|---|
| Tipo de aplicación | Web app monolítica (cliente + servidor en el mismo repo) |
| Frontend | HTML + CSS + JavaScript vanilla (sin framework ni bundler) |
| Backend | Node.js + Express 5 |
| Base de datos | SQLite embebido (`node:sqlite`, `DatabaseSync`) |
| Visión por computadora | MediaPipe Tasks Vision local (Hand / Face Landmarker) |
| Render de juegos | Canvas 2D con resolución lógica fija y pixel art |
| Audio | Web Audio API (chiptune sintetizado, sin archivos de música) |
| Autenticación | No hay login: sesión por nombre guardada en `localStorage` |
| Despliegue | LAN, HTTP `:3000` y HTTPS autofirmado opcional `:3443` |

---

## 2. Stack tecnológico

### 2.1 Dependencias de producción (`package.json`)

| Paquete | Versión | Uso |
|---|---|---|
| `express` | `^5.1.0` | Servidor HTTP, API REST y archivos estáticos |
| `@mediapipe/tasks-vision` | `^1.2.2` | Runtime de landmarks (se sirve local, no por CDN) |
| `selfsigned` | `^5.5.0` | Certificado TLS autofirmado para el modo `--https` |

Scripts disponibles:

| Script | Comando | Función |
|---|---|---|
| `npm start` | `node server.js` | Servidor HTTP en `:3000` |
| `npm run dev` | `node --watch server.js` | Igual + recarga al editar |
| `npm run start:https` | `node server.js --https` | HTTP `:3000` + HTTPS `:3443` |

### 2.2 Requisitos de entorno

- **Node.js ≥ 22.5** (por `node:sqlite`). Probado con Node 24.
- Navegador moderno con **WebAssembly + WebGL** y `getUserMedia`
  (Chrome/Edge recomendados; Firefox y Safari modernos también funcionan).
- La cámara exige **contexto seguro**: `localhost` o HTTPS. En LAN hay que usar
  `https://<IP>:3443` y aceptar el certificado autofirmado.

### 2.3 Decisiones de diseño

- **Sin build**: los archivos se sirven tal cual; no hay transpilación ni minificado.
- **Sin CDN para la IA**: modelos y runtime de MediaPipe viven en `public/`, así la
  feria funciona sin internet (solo las fuentes tipográficas vienen de Google Fonts).
- **Sin dependencias nativas**: SQLite viene incluido en Node, no hay `node-gyp`.

---

## 3. Arquitectura general

```
┌────────────────────────────── NAVEGADOR ──────────────────────────────┐
│                                                                       │
│  index.html  ──▶  CSS (style.css)                                     │
│                                                                       │
│  Módulos JS (IIFE + objetos globales)                                 │
│   ├─ starfield.js   fondo animado                                     │
│   ├─ audio.js       AudioSys: música + SFX                            │
│   ├─ api.js         Api: fetch con timeout                            │
│   ├─ ranking.js     Ranking: render ranking y récords                 │
│   ├─ camera.js      CameraSys: cámara + MediaPipe (único dueño)       │
│   ├─ fruit-slash.js FruitSlash: juego del dedo                        │
│   ├─ space-nose.js  SpaceNose: juego de la nariz                      │
│   ├─ mascot.js      Mascot/Pixi: mascota virtual                      │
│   └─ app.js         orquestador: sesión, pantallas, flujo de juego    │
│                                                                       │
│  Canvas 2D (juegos + estrellas)   ·   DOM (UI)   ·   localStorage     │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ fetch JSON (mismo origen)
┌───────────────────────────────▼───────────────────────────────────────┐
│  server.js — Express 5                                                │
│   ├─ /api/players    POST   registrar / recuperar jugador             │
│   ├─ /api/scores     POST   guardar partida                           │
│   ├─ /api/ranking    GET    top 10 (general | por juego)              │
│   ├─ /api/records    GET    récords + estadísticas                    │
│   ├─ /api/export.csv GET    exportación para docentes                 │
│   ├─ /api/health     GET    health check                              │
│   └─ static          GET    public/ (no-cache para código)            │
│                                                                       │
│  SQLite  data/pixel-arcade.db   (WAL, foreign_keys ON)                │
└───────────────────────────────────────────────────────────────────────┘
```

### 3.1 Patrón de módulos

Cada archivo de `public/js/` es un **IIFE** que expone un único objeto global
(`window.Api`, `window.CameraSys`, `window.FruitSlash`, …). No hay imports ni
`export`: la comunicación es por globals y el orden de `<script>` es intencional.

Orden de carga en `index.html`:

```
starfield → audio → api → ranking → camera → fruit-slash → space-nose → mascot → app
```

`app.js` va último porque depende de todos los demás. Reorganizar el orden rompe
la inicialización.

### 3.2 Separación de responsabilidades

| Responsabilidad | Dueño único |
|---|---|
| Acceso a la cámara y modelos | `camera.js` |
| Flujo permiso → calibración → partida | `app.js` |
| Render y física de cada juego | `fruit-slash.js` / `space-nose.js` |
| Ranking y récords en pantalla | `ranking.js` |
| Llamadas HTTP | `api.js` |
| Música y efectos | `audio.js` |
| Mensajes de la mascota | `mascot.js` |
| Persistencia | `server.js` |

---

## 4. Estructura del proyecto

| Ruta | Rol | Líneas aprox. |
|---|---|---|
| `server.js` | API REST, SQLite, estáticos, HTTPS opcional | 415 |
| `public/index.html` | Registro, home, ranking, récords, overlays y modales | 418 |
| `public/css/style.css` | Sistema visual completo (neón, CRT, responsive) | 1348 |
| `public/js/app.js` | Sesión, navegación, inicio/cierre de juegos | 385 |
| `public/js/fruit-slash.js` | Juego 1 (dedo índice) | 1169 |
| `public/js/space-nose.js` | Juego 2 (nariz) | 1492 |
| `public/js/camera.js` | `getUserMedia` + MediaPipe + vista previa | 314 |
| `public/js/mascot.js` | Mascota Pixi (SVG + animaciones + mensajes) | 304 |
| `public/js/ranking.js` | Render de ranking y récords | 162 |
| `public/js/audio.js` | Secuenciador chiptune + SFX | 227 |
| `public/js/starfield.js` | Fondo de estrellas animado | 121 |
| `public/js/api.js` | Cliente HTTP con timeout | 54 |
| `public/models/` | `hand_landmarker.task` (7,46 MB) y `face_landmarker.task` (3,58 MB) | — |
| `public/vendor/tasks-vision/` | Runtime WASM de MediaPipe (28,64 MB) | — |
| `public/assets/` | Arte de juegos, fondo y sonidos legados | ~46 archivos |
| `data/pixel-arcade.db` | Base SQLite (ignorada por git) | — |

Recursos de arte: `assets/fruit-slash/` (22 archivos), `assets/space-nose/` (23),
`assets/bg/arcade-room.png` (fondo de la home y overlays), `assets/sounds/` (3 audios
legados que ya no se referencian).

---

## 5. Backend

### 5.1 Endpoints

| Método | Ruta | Entrada | Salida | Errores |
|---|---|---|---|---|
| `POST` | `/api/players` | `{ nombre, curso? }` | `{ ok, player, reused }` | 400 nombre/curso inválido |
| `POST` | `/api/scores` | `{ playerId, game, score, level, animal? }` | `{ ok, isGlobalRecord, isPersonalBest }` | 400/404 |
| `GET` | `/api/ranking?game=` | `general` \| `fruit-slash` \| `space-nose` | `{ ok, game, rows[] }` | 400 |
| `GET` | `/api/records` | — | `{ ok, records, stats }` | — |
| `GET` | `/api/export.csv` | — | CSV `text/csv` | — |
| `GET` | `/api/health` | — | `{ ok, players, scores }` | — |

Características transversales:

- `express.json({ limit: '16kb' })`: cuerpo máximo 16 KB.
- `x-powered-by` deshabilitado.
- 404 JSON para `/api/*`; cualquier otra ruta devuelve `index.html` (SPA de una sola página).
- Manejador de errores final que responde `500` con JSON genérico.

### 5.2 Esquema de base de datos

```sql
CREATE TABLE players (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT NOT NULL,
  curso      TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE UNIQUE INDEX idx_players_unique ON players (lower(nombre), lower(curso));

CREATE TABLE scores (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  game       TEXT NOT NULL CHECK (game IN ('fruit-slash','space-nose','animal-crossing')),
  score      INTEGER NOT NULL CHECK (score >= 0 AND score <= 10000000),
  level      INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 999),
  animal     TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX idx_scores_game   ON scores(game);
CREATE INDEX idx_scores_player ON scores(player_id);
```

Notas:

- `PRAGMA journal_mode = WAL` y `PRAGMA foreign_keys = ON`.
- `animal` y el valor `animal-crossing` son **legado**: se conservan por los puntajes
  históricos, pero la app ya no los genera. Cambiar el `CHECK` requeriría migración.
- Existe una **migración automática** al arrancar que reconstruye `scores` si detecta
  `space-pixel` (nombre viejo), falta de `animal-crossing` o falta de la columna `animal`.

### 5.3 Reglas del ranking

- **Ranking general**: por jugador se toma el **máximo puntaje de cada juego** y se
  suman. Orden descendente por total; empate por nombre ascendente. Top 10.
  ```
  total = max(fruit-slash) + max(space-nose) + max(animal-crossing)
  ```
- **Ranking por juego**: máximo puntaje del jugador en ese juego, más nivel máximo y
  cantidad de partidas. Top 10.
- **Récords**: campeón de cada juego, campeón general, jugador más activo (más partidas)
  y estadísticas globales.
- **`stats.totalPoints`** = suma de **todas** las partidas (no deduplica).
- **`stats.championPoints`** = suma de los máximos por jugador y juego (coincide con la
  métrica del ranking general).

### 5.4 Detección de récord

En `POST /api/scores`, antes de insertar:

```js
isGlobalRecord  = scoreInt > 0 && scoreInt > bestBefore;        // mejor de todos en ese juego
isPersonalBest  = scoreInt > playerBestBefore;                 // mejor del jugador en ese juego
```

Se inserta **siempre** la partida (no se deduplica) y luego el cliente muestra
«¡NUEVO RÉCORD MUNDIAL!» o «¡NUEVA MARCA PERSONAL!».

### 5.5 Validación y saneamiento

- `cleanText(valor, max)`: exige string, recorta, colapsa espacios y limita longitud.
- `TEXT_RE = /^[\p{L}\p{N} .()\-°ºª]+$/u`: letras Unicode (tildes, ñ), números,
  espacios, puntos, guiones y paréntesis.
- Nombre: 2–60 caracteres. Curso (legado): 0–30.
- Partida: `playerId` entero > 0, `game` en la lista, `score` finito en `[0, 10 000 000]`,
  `level` entero en `[1, 999]`, `animal` opcional en `['chicken','cow','sheep','duck']`.
- Los nombres se reutilizan **sin distinguir mayúsculas/minúsculas**: si el jugador ya
  existe, se devuelve el mismo `id` con `reused: true`.

### 5.6 Exportación CSV

- Cabecera: `nombre,curso,juego,puntaje,nivel,animal,fecha`.
- Escapa comillas duplicándolas y encierra los textos entre comillas.
- Prefijo BOM (`\uFEFF`) para que Excel abra bien los acentos.
- Separador de línea `\r\n`; `Content-Disposition: attachment`.

### 5.7 Estáticos y caché

```js
express.static('public', {
  extensions: ['html'],
  setHeaders(res, filePath) {
    if (/\.(task|wasm|mjs)$/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=86400');
    else res.setHeader('Cache-Control', 'no-cache');
  },
});
```

- Código y HTML: `no-cache` (siempre revalida) para evitar servir JS viejo en la feria.
- Modelos y WASM: caché de 1 día por su tamaño.
- Además, los assets llevan query `?v=N` en `index.html` como cache-busting manual.

### 5.8 HTTPS opcional

Con `--https` se genera un certificado autofirmado en memoria (`selfsigned`, 825 días,
RSA 2048, SAN `localhost`, `127.0.0.1`, `::1`) y se levanta un segundo servidor en
`:3443`. Si falla, el HTTP sigue funcionando. El navegador mostrará una advertencia
la primera vez.

### 5.9 Arranque

Escucha en `0.0.0.0` (LAN), imprime las IPs físicas y separa adaptadores virtuales
(VMware, VirtualBox, Hyper-V, Docker, etc.) mediante una regex. `PORT` y `HTTPS_PORT`
son configurables por variable de entorno.

---

## 6. Frontend

### 6.1 Pantallas y navegación

```
#screen-register  ──(registro OK)──▶  #screen-home
                                        ├─ #inicio   (hero)
                                        ├─ #juegos   (2 tarjetas)
                                        ├─ #ranking  (pestañas + podio + lista)
                                        └─ #records  (4 tarjetas)

#game-fruit-slash / #game-space-nose  (overlays a pantalla completa)
#camera-gate                          (modal de permiso)
#gameover-modal                       (fin de partida)
#toast                                (avisos)
```

- El cambio de pantalla es por clase `.hidden` (`display: none !important`).
- `showRegister()` y `enterPlatform()` manejan el estado y el foco del formulario.

### 6.2 Sesión del jugador

- Clave `localStorage`: `pixel-arcade-player`.
- Contenido: `{ id, nombre, curso }` (el curso puede ser `''`).
- Al cargar: si hay sesión válida se entra directo; si no, se muestra el registro.
- «Cambiar jugador» limpia la sesión y vuelve al registro.
- No hay cookies ni tokens: la identidad es el `id` numérico devuelto por la API.

### 6.3 Flujo de una partida

```
Click en JUGAR
  → openGame(game): muestra overlay + sonido de moneda
  → promptGate(game): modal «ACTIVAR CÁMARA»
  → startWithCamera(game):
       CameraSys.start(kind)            // getUserMedia + modelo MediaPipe
       CameraSys.mountPreview(stage)    // vista previa espejada + landmarks
       FruitSlash.start(...) | SpaceNose.start(...)
  → calibración obligatoria (7 objetivos)
  → partida
  → game over:
       CameraSys.stop()                 // apaga la cámara
       modal con puntaje
       POST /api/scores
       ranking y récords se refrescan
  → OTRA VEZ (recalibra) | MENÚ PRINCIPAL
```

En cualquier salida (`btn-quit`, `btn-quit-2`) se llama `closeCurrentGame()`, que
detiene el juego, apaga la cámara, oculta el overlay y refresca el ranking.

### 6.4 Cliente HTTP (`api.js`)

- `AbortController` con timeout de **10 s**.
- Errores traducidos a mensajes en español («El servidor tardó demasiado…»,
  «No se pudo conectar con el servidor…»).
- `submitScore` fuerza `Math.floor` en `score` y `level`.
- Solo se envían JSON por `POST`; el resto son `GET`.

### 6.5 Render de ranking (`ranking.js`)

- Pestañas: `general`, `fruit-slash`, `space-nose`.
- Podio con orden visual `[2°, 1°, 3°]`.
- Escapa HTML de nombres y cursos (`.replace(/[&<>"']/g, …)`) para evitar XSS.
- Marca la fila del jugador actual con `.is-me`.
- En el ranking general muestra el desglose `FRUIT x + SPACE y` y añade `+ CRUZA z`
  **solo si** el jugador tiene puntos históricos de Animal Crossing.

---

## 7. Visión por computadora

### 7.1 Captura

```js
navigator.mediaDevices.getUserMedia({
  video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
  audio: false,
});
```

- `audio: false`: no se pide micrófono.
- `<video>` creado en memoria, `muted`, `playsInline` (compatible con iOS).
- Se espera `loadedmetadata` (con timeout de 2,5 s) para conocer las dimensiones reales.

### 7.2 Modelos

| Juego | Modelo | Configuración |
|---|---|---|
| Fruit Slash | `HandLandmarker` | `numHands: 1`, `runningMode: 'VIDEO'` |
| Space Nose | `FaceLandmarker` | `numFaces: 1`, sin blendshapes |

- Delegado **GPU** con *fallback* automático a **CPU**.
- Umbrales: detección 0,55 · presencia 0,55 · tracking 0,5.
- Carga perezosa: el modelo se instancia la primera vez que se abre cada juego.
- Runtime y modelos se sirven desde el mismo origen (`/vendor/tasks-vision`,
  `/models/*.task`), sin CDN.

### 7.3 Optimización por frame

`detectHand()` / `detectFace()` cachean el resultado usando `video.currentTime`:

```js
const t = video.currentTime;
if (t === lastVideoTime) return lastResult;  // no re-inferir el mismo frame
```

Así, aunque el `requestAnimationFrame` corra a 60 fps y la cámara a 30 fps, el modelo
se ejecuta como máximo una vez por frame de video.

### 7.4 Vista previa

- Miniatura en la esquina inferior derecha del escenario (`.cam-preview`).
- Video **espejado** con `transform: scaleX(-1)`.
- Canvas superpuesto con landmarks: dedo índice en verde, ojos/nariz en amarillo/magenta.
- Etiqueta «VISTA PREVIA» y punto rojo parpadeante.

### 7.5 Privacidad

- No se graba, almacena ni transmite video ni frames.
- Los frames solo se procesan en memoria del navegador.
- Al salir o al terminar la partida se detienen **todas** las pistas del stream
  (`track.stop()`) y se libera el `<video>`.

### 7.6 Errores de cámara mapeados

| Causa | Mensaje |
|---|---|
| Sin contexto seguro | Explica usar `localhost` o HTTPS `:3443` |
| Navegador sin `getUserMedia` | «Este navegador no soporta acceso a la cámara» |
| `NotAllowedError` | Permiso denegado: habilitar en el candado |
| `NotFoundError` | No hay cámara conectada |
| `NotReadableError` | Cámara ocupada por otra app |
| `OverconstrainedError` | La cámara no cumple los requisitos |

---

## 8. Juego 1 — FRUIT SLASH

### 8.1 Concepto

Frutas y bombas salen lanzadas desde abajo; el jugador las corta moviendo el dedo
índice frente a la cámara. Cortar frutas suma puntos; tocar una bomba cuesta una vida.

### 8.2 Parámetros

| Constante | Valor | Significado |
|---|---|---|
| `W × H` | 900 × 600 | Resolución lógica del canvas |
| `GRAVITY` | 1500 px/s² | Aceleración de caída |
| `GAME_SECONDS` | 75 s | Duración de la partida |
| `FRUITS_PER_LEVEL` | 12 | Frutas para subir de nivel |
| Vidas iniciales | 3 | Se pierde una por bomba |
| `FIRE`/spawn | variable | Aumenta con el nivel |

### 8.3 Puntaje

- Fruta cortada: **10 a 25 puntos** según el tipo (13 tipos: arándano 25, cereza 25,
  kiwi 20, frutilla 20, tomate 20, pera 15, mandarina 15, durazno 15, manzana verde 10,
  naranja 10, banana 10, coco 10, granada 10).
- Combo: 3 o más frutas en un mismo gesto → **+15 por fruta del combo**.
- Subir de nivel: **+100** y aumento de dificultad.
- Bomba: **−1 vida**; a 0 vidas termina la partida.
- Al terminar por tiempo se cierra la partida con el puntaje acumulado.

### 8.4 Detección del corte

- Se usa el landmark **8** (punta del dedo índice).
- Se normaliza a coordenadas del canvas y se guarda un historial corto del movimiento.
- La colisión es **segmento–círculo**: el segmento entre la posición anterior y la actual
  del dedo se prueba contra el radio de cada fruta (`segmentHitsCircle`).
- Esto permite cortes rápidos sin perder frutas entre frames.

### 8.5 Calibración obligatoria

- **7 objetivos** en ruta «Z»: centro → arriba-izquierda → arriba-derecha →
  abajo-izquierda → abajo-derecha → centro-arriba → centro-abajo.
- Hay que mantener la punta del dedo dentro del círculo **0,35 s** (`CALIB_DWELL`)
  con radio válido de **46 px** (`CALIB_RADIUS`).
- Barre todo el campo para validar el rango real de movimiento antes de jugar.
- Si se pierde la mano se muestra un aviso; al completar los 7 objetivos empieza la partida.

### 8.6 Arte y respaldo

- Frutas: PNG del pack «2D - 78 Fruits» (carpeta `assets/fruit-slash/`).
- Bombas: 4 poses + 4 llamas + glow (pack «Lit Bomb»).
- Si un asset no carga, se usa un **sprite pixel-art dibujado en canvas** con
  `imageSmoothingEnabled = false`. El juego nunca se rompe por arte faltante.
- Fondo synthwave pre-renderizado una sola vez en un canvas fuera de pantalla.

### 8.7 Interfaz del módulo

```js
FruitSlash.init()        // prepara canvas, sprites y fondo
FruitSlash.start({ onGameOver, onLevelUp })
FruitSlash.stop()
FruitSlash.setPaused(bool) · togglePause() · isPaused()
```

---

## 9. Juego 2 — SPACE NOSE

### 9.1 Concepto

Homenaje a *Space Invaders*: oleadas de invasores descienden mientras la nave del
jugador los esquiva y dispara sola. La nave se mueve con la **nariz**.

### 9.2 Parámetros

| Constante | Valor | Significado |
|---|---|---|
| `W × H` | 900 × 620 | Resolución lógica |
| `ALIEN_COLS × ROWS` | 8 × 4 | 32 invasores por oleada |
| `BREACH_Y` | 452 | Línea de invasión |
| `DEFENSE_BOTTOM` | 502 | Base de los edificios/bunkers |
| `FIRE_COOLDOWN` | 0,22 s | Cadencia del disparo automático |
| Vidas iniciales | 3 | Se pierde una al recibir impacto |
| `SHIP_MIN_Y` | 34 % de H | Límite superior de la nave |

### 9.3 Puntaje

| Acción | Puntos |
|---|---|
| Invasor tipo calamar (`squid`) | 30 |
| Invasor tipo cangrejo (`crab`) | 20 |
| Invasor tipo pulpo (`octo`) | 10 |
| Oleada superada | `100 × nivel` |
| OVNI (bonus aleatorio) | 100 / 150 / 300 |

- Cada oleada aumenta velocidad y frecuencia de disparo enemigo.
- El OVNI aparece cada 16–26 s y cruza la pantalla.

### 9.4 Mecánicas

- **Nave**: sigue la nariz con suavizado; límites laterales y verticales.
- **Disparo**: automático, sin acción del jugador.
- **Bunkers**: 4 estructuras destructibles en grilla (celdas de 8 px, 2 impactos por
  celda); se degradan visualmente con cada impacto.
- **Invasores**: marchan en bloque, bajan al tocar el borde y aceleran al reducirse.
- **Colisiones**: bala–invasor, bala–bunker, bala enemiga–nave, invasor–línea de invasión.
- **Vidas**: 3; al llegar a 0 termina la partida (con breve demora para la explosión).

### 9.5 Calibración

- 7 objetivos, permanencia **0,40 s** y radio **54 px**.
- Usa el landmark **1** (punta de la nariz) del `FaceLandmarker`.

### 9.6 Arte y respaldo

- Sprites de invasores en PNG (pack 32×32) y nave con 4 estados de daño
  (`hull-full`, `hull-slight`, `hull-very`, `hull-damaged`).
- Los bunkers usan arte de defensa (`furnace`, `tank`, `reactor`, `processor`).
- Respaldo: mapas de píxeles dibujados en canvas (`pixelSprite`) si falta un PNG.

---

## 10. Mascota Pixi

### 10.1 Diseño

- Sprite SVG original con `viewBox="0 0 64 64"` y `shape-rendering="crispEdges"`.
- Paleta: celeste `#7fd7ff`, azul eléctrico `#05f1ff`, azul `#4a7cf5`, morado `#b537f5`,
  rosa neón `#ff2bd6`.
- Partes: cuerpo escalonado con gradiente, visor oscuro, ojos cian con brillo,
  sonrisa, aletas laterales, brazos, pies, antena con estrella y halo inferior.
- Es **el mismo sprite** en todas las secciones (un solo generador, IDs de gradiente únicos).

### 10.2 Ubicaciones

| Instancia | Lugar | Comportamiento |
|---|---|---|
| `register` | Pantalla de registro | Saludo inicial + animación de saludo |
| `menu` | Sección de juegos (centrada) | Bienvenida personalizada + consejos rotativos cada 13 s |
| `gameover` | Modal de fin de partida | Felicitación / ánimo según resultado |
| `cheer-*` | Dentro de cada escenario | Reacción breve al subir de nivel |

### 10.3 Animaciones (CSS)

| Animación | Implementación |
|---|---|
| Flotación | `translateY` senoidal continua (3,4 s) |
| Parpadeo | `scaleY` de los ojos con `steps()` cada 4,6 s |
| Saludo | Rotación del brazo derecho en 4 ciclos |
| Salto | `translateY` en dos tiempos |
| Celebración | Saltos alternados con rotación + destellos |
| Tristeza | Inclinación suave y ojos entrecerrados |

Todas se desactivan con `prefers-reduced-motion: reduce`.

### 10.4 Mensajes

- Globo de diálogo con plaquita «PIXI» y efecto **máquina de escribir** (16 ms/carácter).
- `aria-live="polite"` en el texto para lectores de pantalla; el dibujo es `aria-hidden`.
- Mensajes contextuales: bienvenida con el primer nombre, tips de cada juego,
  récord mundial, marca personal, buena partida y ánimo al perder.
- No tapa controles: en partida aparece abajo a la izquierda, se oculta a los 2,4 s y
  el HUD está arriba; los modales y overlays tienen su propio espacio.

---

## 11. Audio

- **Motor**: Web Audio API, todo sintetizado (no hay archivos de música).
- **Música**: secuenciador de 132 BPM, 32 pasos (4 compases de 8 corcheas) con
  bajo triangular, melodía cuadrada, bombo senoidal y hi-hat de ruido.
- **Efectos**: moneda, corte, combo, bomba, vida perdida, subida de nivel, game over,
  disparo, misil, impacto, OVNI, bunker, marcha de invasión.
- **Desbloqueo**: el `AudioContext` se reanuda en el primer gesto
  (`pointerdown`/`keydown`) por la política de autoplay.
- **Persistencia**: `localStorage['pixel-arcade-sound']` (`on`/`off`).
- **Ducking**: la música baja de volumen cuando corresponde.

---

## 12. Estética, UX y rendimiento

### 12.1 Sistema visual

```css
--bg: #05051a;  --panel: #12123a;  --ink: #f5f3ff;  --ink-dim: #9d9bd6;
--pink: #ff2bd6; --cyan: #05f1ff;  --yellow: #ffe600; --green: #39ff14;
--purple: #b537f5; --orange: #ff9f1c; --red: #ff3131;
```

- Tipografías: **Press Start 2P** (títulos/HUD) y **VT323** (texto), desde Google Fonts.
- Estética CRT: overlay fijo con scanlines (`repeating-linear-gradient`) y viñeta radial.
- Fondo de estrellas animado en canvas (estrellas, píxeles flotantes y estrellas fugaces).
- Imagen de sala arcade como fondo de la home y de los overlays de juego.
- Bordes duros, sombras sólidas y botones tipo arcade.

### 12.2 Responsive

- Grid del hero y de tarjetas pasa a una columna en `≤ 940 px`.
- Menú superior oculto en móvil; HUD y modales se compactan en `≤ 560 px`.
- Escenario de juego flexible: el canvas mantiene su relación de aspecto y se ajusta
  al alto disponible (`max-width/max-height` + `aspect-ratio`).

### 12.3 Rendimiento

- Resolución lógica fija (900×600 / 900×620) escalada por CSS: la física no depende
  del tamaño de pantalla.
- Fondos y sprites pre-renderizados en canvases fuera de pantalla.
- Inferencia de MediaPipe cacheada por frame de video.
- `devicePixelRatio` limitado a 2 en el fondo de estrellas.
- `will-change`/transformaciones CSS para animaciones de la mascota.

### 12.4 Accesibilidad

- `aria-label` en secciones, botones y diálogos; `role="dialog"` + `aria-modal`.
- Pestañas del ranking con `role="tablist"`/`role="tab"` y `aria-selected`.
- Texto de la mascota en `aria-live="polite"`.
- `prefers-reduced-motion` desactiva animaciones y suavizado de scroll.
- Contraste alto (neón sobre fondos oscuros) y foco visible en inputs.

---

## 13. Datos, privacidad y seguridad

| Tema | Implementación |
|---|---|
| Datos personales | Solo nombre (y curso legado opcional) |
| Video | Nunca sale del navegador; no se graba |
| Micrófono | No se solicita (`audio: false`) |
| Cookies | No se usan |
| Almacenamiento local | Sesión y preferencia de sonido |
| Validación | Servidor: tipo, rango, regex y longitud |
| XSS | Escape de HTML al renderizar ranking y récords |
| Inyección SQL | Consultas preparadas (`db.prepare`) en todas las operaciones |
| Fuerza bruta / abuso | No hay rate limiting (entorno de feria, LAN) |
| Integridad del puntaje | El puntaje lo calcula el cliente: no hay anti-cheat |

**Limitación conocida**: al no haber autenticación, cualquiera puede registrarse con un
nombre existente y sumar partidas a ese jugador. Para un entorno de feria se priorizó
la simplicidad; en producción habría que añadir identificación y validación del lado
del servidor.

---

## 14. Despliegue y operación

### 14.1 Puesta en marcha

```bash
npm install
npm start            # http://localhost:3000
npm run start:https  # + https://localhost:3443
```

### 14.2 Uso en la feria (LAN)

1. Ejecutar `npm run start:https` en la PC anfitriona.
2. Abrir el puerto 3000 (y 3443) en el firewall de Windows.
3. En cada dispositivo entrar a `https://<IP>:3443`.
4. Aceptar la advertencia del certificado («Avanzado → Continuar»).
5. Verificar `GET /api/health`.

### 14.3 Operación

- La base se crea sola en `data/pixel-arcade.db`.
- **No borrar** ese archivo: elimina todo el ranking.
- El servidor imprime las IPs LAN reales y marca los adaptadores virtuales.
- `GET /api/export.csv` permite descargar todas las partidas para análisis docente.

### 14.4 Mantenimiento

- Al modificar JS/CSS hay que subir el `?v=N` de **todos** los assets en `index.html`.
- No ejecutar migraciones manuales: la de `space-pixel → space-nose` es automática.
- No reordenar los `<script>` de `index.html`.

---

## 15. Pruebas y calidad

- **No hay** suite de tests, linter, build ni typecheck configurados.
- Verificación usada en el proyecto:
  - `node --check` sobre `server.js` y cada JS del cliente.
  - `GET /api/health` para confirmar servidor y base.
  - Consola del navegador sin errores y revisión del DOM.
- El navegador embebido puede denegar la cámara: eso valida el estado de error, pero
  el tracking real solo se prueba en Chrome/Edge con permiso concedido.

---

## 16. Limitaciones y trabajo futuro

Limitaciones actuales:

- Cámara obligatoria: no hay controles alternativos por mouse/teclado (decisión de diseño).
- HTTPS autofirmado obligatorio en LAN (molestia del aviso de certificado).
- Puntajes calculados en el cliente (sin anti-cheat).
- Ranking limitado a top 10.
- Datos legados de Animal Crossing conservados en la base pero fuera de la UI.

Mejoras posibles:

- Autenticación simple o código de jugador para evitar suplantación.
- Validación de puntajes del lado del servidor (firma o replay).
- PWA con caché offline de modelos y assets.
- Tests unitarios de la lógica de puntaje y del ranking.
- Panel docente con estadísticas por curso.
- Limpieza definitiva del esquema legado (`animal`, `animal-crossing`) con migración.

---

## 17. Anexos

### 17.1 Constantes clave

| Archivo | Constante | Valor |
|---|---|---|
| `fruit-slash.js` | `W, H` | 900 × 600 |
| `fruit-slash.js` | `GRAVITY` | 1500 |
| `fruit-slash.js` | `GAME_SECONDS` | 75 |
| `fruit-slash.js` | `FRUITS_PER_LEVEL` | 12 |
| `fruit-slash.js` | `CALIB_DWELL` / `CALIB_RADIUS` | 0,35 s / 46 px |
| `space-nose.js` | `W, H` | 900 × 620 |
| `space-nose.js` | `ALIEN_COLS × ROWS` | 8 × 4 |
| `space-nose.js` | `FIRE_COOLDOWN` | 0,22 s |
| `space-nose.js` | `CALIB_DWELL` / `CALIB_RADIUS` | 0,40 s / 54 px |
| `audio.js` | `BPM` | 132 |
| `api.js` | `TIMEOUT_MS` | 10 000 |
| `server.js` | Límite JSON | 16 KB |
| `server.js` | Puntaje máximo | 10 000 000 |

### 17.2 Glosario

- **Landmark**: punto 3D (x, y, z normalizados) que devuelve MediaPipe.
- **Calibración**: recorrido guiado de 7 objetivos para validar el rango de movimiento.
- **Overlay**: capa a pantalla completa donde corre el juego.
- **Gate**: modal previo que pide activar la cámara.
- **Bunker**: estructura destructible de Space Nose.
- **WAL**: modo de journaling de SQLite que mejora la concurrencia.
- **IIFE**: función autoejecutable que encapsula cada módulo JS.

### 17.3 Comandos útiles

```bash
npm install
npm start
npm run dev
npm run start:https

curl http://localhost:3000/api/health
curl "http://localhost:3000/api/ranking?game=general"
curl http://localhost:3000/api/records
curl -o partidas.csv http://localhost:3000/api/export.csv

node --check server.js
node --check public/js/app.js
```
