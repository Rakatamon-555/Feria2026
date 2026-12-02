# PIXEL ARCADE

Máquina recreativa retro (años 80/90) hecha para la **Feria de Informática**.
Los estudiantes se registran, juegan dos títulos originales **controlados con la
cámara web**, compiten en un **ranking general compartido** entre todos
los dispositivos de la red y están acompañados por **Pixi**, la mascota pixel
art que saluda, da consejos y festeja los récords.

Estética: pixel art · neón · CRT · tipografía *Press Start 2P* · sonido 8 bits.

## Juegos incluidos

| Juego | Cómo se controla | Descripción |
|---|---|---|
| **FRUIT SLASH** | **Dedo índice** frente a la cámara (MediaPipe Hand Landmarker) | Cortá frutas que saltan por el aire. Esquivá las bombas (−1 vida). 75 segundos, niveles progresivos y combos. |
| **SPACE NOSE** | **Nariz** para mover la nave + **disparo automático** (MediaPipe Face Landmarker) | Shooter de oleadas estilo Space Invaders: 4 filas de invasores, **edificios de fábrica destruibles** que defendés, OVNI con puntaje bonus. El cañón dispara solo: concentrate en pilotar. |

**La cámara es obligatoria** en ambos juegos. No existen controles alternativos
de mouse o teclado: la consigna del proyecto exige control real por cámara, con
permiso explícito, vista previa, calibración obligatoria antes de cada partida,
y sin almacenar ni grabar imágenes ni videos del jugador.

**Pixi** es la mascota del proyecto: un sprite vectorial original (sin imágenes
externas) que recibe al jugador, rota consejos en el menú, reacciona al subir de
nivel y comenta el resultado en GAME OVER. Se puede desactivar respetando
`prefers-reduced-motion`.

## Requisitos

- **Node.js 24** (probado con 24.19). Es obligatorio: la base usa el módulo
  integrado `node:sqlite` (disponible desde Node 22.5). Sin dependencias
  nativas ni compilación.
- **Una webcam** por cabina/puesto de juego.
- **Contexto seguro para la cámara**: `localhost` o **HTTPS**.
  - En la misma PC donde corre el servidor: `http://localhost:3000` funciona perfecto.
  - Desde otros dispositivos de la red (tablets/celulares/otras PCs): hace falta
    HTTPS (ver más abajo) o el flag de Chrome `#unsafely-treat-insecure-origin-as-secure`.
- **Navegador**: Google Chrome o Microsoft Edge recomendados (mejor soporte de
  cámara y MediaPipe).

## Instalación y ejecución

```bash
npm install
npm start          # HTTP en http://localhost:3000
```

Para la feria (con HTTPS autofirmado para la cámara en otros dispositivos):

```bash
npm run start:https
# HTTP  → http://localhost:3000        (para la PC local)
# HTTPS → https://<IP-DE-ESTA-PC>:3443 (para tablets/celulares de la red)
```

Con `--https` el servidor genera un certificado autofirmado en el momento
(no se guarda en disco). La primera vez, el navegador mostrará una advertencia
de certificado: **Avanzado → Continuar**. La cámara funcionará igualmente.

### Acceso desde los dispositivos de la red (paso a paso)

1. **El servidor imprime las direcciones exactas al arrancar** (IPs reales de tu
   red; los adaptadores virtuales van marcados como "ignorar"). Por si acaso,
   también podés verla a mano:
   - Windows: `ipconfig` → "Dirección IPv4" (por ejemplo `192.168.1.45`).
2. Desde la propia PC: abrí `http://localhost:3000` (cámara OK).
3. Desde tablets/celulares/otras PCs: abrí `https://192.168.1.45:3443`
   (con `--https`) y aceptá el certificado.
   - Plan B (solo Chrome, sin HTTPS): habilitá el flag
     `chrome://flags/#unsafely-treat-insecure-origin-as-secure`, agregá
     `http://192.168.1.45:3000`, "Relaunch". La cámara funcionará sobre HTTP.
   - Plan C: instalar un certificado local confiable con
     [mkcert](https://github.com/FiloSottile/mkcert) y servir el 443 con él.
4. Si Windows muestra el aviso de Firewall la primera vez, elegí **Permitir acceso**
   (red privada), o abrí los puertos a mano:
   ```powershell
   New-NetFirewallRule -DisplayName "PIXEL ARCADE" -Direction Inbound -Protocol TCP -LocalPort 3000,3443 -Action Allow
   ```

> **Sin HTTPS ni localhost, el navegador bloquea la cámara** (política de
> `getUserMedia`). Es una limitación de los navegadores, no del proyecto.

## Publicar en internet (Oracle Cloud Always Free)

El repo incluye todo listo para desplegar con **Docker + Caddy** (HTTPS
automático con Let's Encrypt) y disco persistente para SQLite:

```bash
cp .env.example .env    # completá SITE_ADDRESS (ej: pixel-arcade.duckdns.org)
docker compose up -d --build
```

- **Costo:** $0 en Oracle Cloud Always Free (VM AMD Micro o Ampere A1).
- **Persistencia:** la base vive en `./data` (volumen montado), sobrevive
  reinicios y actualizaciones.
- **Sin sleep:** no hay arranques en frío en plena feria.
- **HTTPS:** Caddy emite y renueva el certificado solo.
- **Respaldos:** `docker compose exec -T app node scripts/backup-db.js`.

La guía paso a paso (crear la VM, abrir puertos, DNS, respaldos, protección
básica y solución de problemas) está en **[DEPLOY.md](DEPLOY.md)**.

> Si la feria es en el mismo salón, la LAN sigue siendo más confiable: no
> depende del internet del colegio. La nube sirve para acceso remoto.

## Cómo funciona el control por cámara

### Flujo de cada partida (igual para los dos juegos)

1. El jugador toca **JUGAR** → se abre el modal **CONTROL POR CÁMARA**
   (qué va a hacer + aviso de privacidad).
2. Toca **ACTIVAR CÁMARA** → el navegador pide permiso (una sola vez).
3. Se carga el modelo de MediaPipe **local** (`/models/*.task`, sin internet)
   y aparece la **vista previa** en la esquina inferior del juego con los
   puntos de tracking en vivo.
4. **CALIBRACIÓN OBLIGATORIA** (cada partida):
   - *Fruit Slash*: tocá los **7 objetivos** con la punta del dedo índice
     (mantené el contacto 0,35 s por objetivo).
   - *Space Nose*: mirá con la **nariz** los **6 objetivos** en pantalla
     (aguantá 0,40 s en cada uno). El juego mide tu rango real de
     movimiento y mapea la nave a tu comodidad.
5. Se apaga el modal y arranca la partida. **Al salir o al terminar, la
   cámara se apaga** (se cortan los streams; nada queda encendido).

### FRUIT SLASH — dedo índice

- MediaPipe **Hand Landmarker** (float16, 21 puntos). Punto 8 = punta del índice.
- La punta del dedo se dibuja en pantalla como una cruceta verde; su rastro
  es la "cuchilla" (línea cian/blanca con brillo).
- Cortar una fruta: +10 a +20 según la fruta. Bombas: **−1 vida** (3 vidas).
- Combos: 3+ frutas en un mismo tajo = bonus y cartel "¡COMBO xN!".
- 75 segundos; cada 12 frutas sube el nivel (más velocidad, más bombas).

### SPACE NOSE — nariz (disparo automático)

- MediaPipe **Face Landmarker** (468 puntos). Punto 1 = punta de la nariz.
- La nave sigue la nariz en **horizontal y vertical** (con suavizado).
- El cañón **dispara misiles solo** cada ~0.22 segundos; no hay que guiñar
  ni parpadear: jugar es puro pilotaje con la nariz.
- **Calibración obligatoria**: al mirar los 6 objetivos, la app mide tu rango
  real de movimiento y mapea la nave a tu zona de comodidad.
- Oleadas infinitas de invasores, búnkeres destructibles, OVNI bonus,
  3 vidas, niveles que aceleran la formación y el clásico compás de invasión
  que acelera a medida que caen los invasores.

### Privacidad (garantías del sistema)
- **No se graba, almacena ni transmite ningún frame, imagen o video.**
  Los frames del `<video>` se procesan en memoria y se descartan.
- No hay `MediaRecorder`, ni canvas-captura para disco, ni envío de datos
  a ningún servidor (los únicos datos que viajan son **nombre y puntaje**).
- Al salir del juego o en GAME OVER, **la cámara se apaga por completo**
  (`track.stop()` en todos los tracks).
- Sin cámara o con permiso denegado, el juego **no arranca** (por consigna);
  se muestra el motivo en pantalla con instrucciones para habilitarla.

## Ranking y récords

- **GENERAL**: suma de la **mejor marca** del jugador en cada juego.
- **FRUIT SLASH / SPACE NOSE**: mejor puntaje individual.
- **SALÓN DE LA FAMA**: campeón de cada juego, campeón general, jugador más
  activo + totales de la feria.
- El puntaje se guarda solo al terminar cada partida
  (`POST /api/scores`), asociado al nombre del jugador.
- Un mismo nombre (sin distinguir mayúsculas) recupera siempre el mismo
  jugador, así el ranking no se fragmenta si alguien vuelve otro día.

### Exportar resultados (docentes)

Descargá todas las partidas en CSV desde el ícono de descarga en la sección
de ranking, o directo: **http://localhost:3000/api/export.csv**

### Base de datos

SQLite en `data/pixel-arcade.db` (se crea sola). Para empezar de cero,
apagá el servidor y borrá ese archivo (¡pierde el ranking!).
Si la base viene de una versión vieja con el juego `space-pixel`, el servidor
la **migra sola** a `space-nose` al arrancar.

## Especificaciones técnicas

### Stack

| Capa | Tecnología |
|---|---|
| Servidor | Node.js 24 + Express 5, sin bundler ni transpilador |
| Base de datos | SQLite embebido vía `node:sqlite` (`DatabaseSync`, WAL) |
| Frontend | HTML + CSS + JavaScript vanilla, Canvas 2D y SVG |
| Visión | MediaPipe Tasks Vision **local** (Hand + Face Landmarker, WASM) |
| Audio | Web Audio API (música y efectos generados en vivo) |
| HTTPS opcional | `selfsigned` en desarrollo; Caddy + Let's Encrypt en producción |
| Contenedores | Docker multi-stage simple + Docker Compose |

### API REST

| Método | Ruta | Descripción |
|---|---|---|
| `POST` | `/api/players` | Registra o recupera un jugador por nombre (máx. 80 caracteres). |
| `POST` | `/api/scores` | Guarda una partida y devuelve `isGlobalRecord` e `isPersonalBest`. |
| `GET` | `/api/ranking?game=` | Top 10 de `general`, `fruit-slash` o `space-nose`. |
| `GET` | `/api/records` | Campeones por juego y estadísticas globales. |
| `GET` | `/api/export.csv` | Exporta todas las partidas (para docentes). |
| `GET` | `/api/health` | Estado del servicio, jugadores y partidas. |

### Esquema de datos

```sql
players(id INTEGER PK AUTOINCREMENT, nombre TEXT, curso TEXT, created_at TEXT)
scores(id INTEGER PK AUTOINCREMENT, player_id INTEGER REFERENCES players(id)
       ON DELETE CASCADE, game TEXT CHECK (...), score INTEGER CHECK (0..10000000),
       level INTEGER CHECK (1..999), animal TEXT, created_at TEXT)
```

- `game` acepta `fruit-slash`, `space-nose` y `animal-crossing` (el último se
  conserva en el backend por compatibilidad histórica, aunque no está en la UI).
- `animal` acepta `chicken`, `cow`, `sheep`, `duck` (legado).
- `curso` se conserva como columna opcional legada; el registro actual solo
  pide nombre.

### Reglas del ranking

- **General:** suma de la mejor marca de cada jugador en cada juego.
- **Por juego:** mejor puntaje individual.
- **Récord mundial:** puntaje nuevo estrictamente mayor al máximo histórico del
  juego y mayor que cero.
- **Marca personal:** mayor al mejor puntaje previo del mismo jugador.

### Validación y límites

- Nombre: 2–80 caracteres, espacios colapsados; reutiliza el jugador sin
  distinguir mayúsculas.
- Puntaje: entero entre 0 y 10 000 000; nivel entre 1 y 999.
- Escritura de puntajes solo por API; los clientes nunca tocan SQLite.
- Caché: `no-cache` para código y HTML; 24 h para `.task`, `.wasm` y `.mjs`.
- Tamaño de assets: ~42 MB de modelos/WASM locales (sin CDN).

### Navegadores

- Chrome/Edge actualizados (mejor soporte de MediaPipe y cámara).
- La cámara requiere contexto seguro: `localhost` o HTTPS.
- Sin cámara o sin permiso, el juego no arranca (por consigna) y muestra el
  motivo con instrucciones.

## Validación antes de publicar

No hay suite de tests ni linter. Checklist mínima:

```bash
# 1. Sintaxis de todo el JS del servidor y del cliente
for f in server.js public/js/*.js; do node --check "$f"; done

# 2. Salud y datos
curl -s http://localhost:3000/api/health
curl -s http://localhost:3000/api/ranking?game=general

# 3. Referencias locales (modelos, CSS, scripts)
node -e "const h=require('fs').readFileSync('public/index.html','utf8');console.log((h.match(/\?v=/g)||[]).length,'assets versionados')"
```

En el navegador: consola sin errores, registro, los dos juegos con permiso +
calibración, ranking y GAME OVER. Con Docker: `docker compose ps` debe mostrar
`app` como `healthy` y `caddy` arriba.

## Estructura

```
├─ server.js              # Express + node:sqlite (API REST, estáticos, HTTPS opcional)
├─ package.json
├─ Dockerfile             # Imagen Node 24 para producción
├─ compose.yaml           # app + Caddy (HTTPS) + volumen de datos
├─ Caddyfile              # Proxy inverso y certificado automático
├─ scripts/backup-db.js   # Respaldo consistente de SQLite
├─ DEPLOY.md              # Guía de despliegue en Oracle Cloud
├─ public/
│  ├─ index.html          # Pantallas: registro → home → juegos (+ modales cámara/game over)
│  ├─ css/style.css       # Neón, CRT, scanlines, responsive
│  ├─ js/
│  │  ├─ starfield.js     # Fondo animado de estrellas y píxeles
│  │  ├─ audio.js         # Música chiptune + SFX (Web Audio API)
│  │  ├─ api.js           # Cliente de la API
│  │  ├─ ranking.js       # Ranking y Salón de la Fama
│  │  ├─ camera.js        # Cámara: permiso, MediaPipe, vista previa espejada
│  │  ├─ mascot.js        # Pixi: sprite SVG, consejos y reacciones
│  │  ├─ fruit-slash.js   # Juego 1 (dedo índice)
│  │  ├─ space-nose.js    # Juego 2 (nariz + disparo automático)
│  │  └─ app.js           # Sesión, navegación, flujo cámara → calibración → juego
│  ├─ models/             # Modelos MediaPipe LOCALES (sin CDN)
│  │  ├─ hand_landmarker.task
│  │  └─ face_landmarker.task
│  ├─ assets/bg/          # Fondo pixel art de la sala arcade
│  ├─ assets/space-nose/  # Naves del juego 2 (packs locales)
│  │  ├─ hull-full.png · hull-slight.png · hull-very.png · hull-damaged.png
│  │  ├─ engine-powering.png    # llama animada del motor
│  │  ├─ shield-invincible.png  # escudo post-impacto
│  │  ├─ bullet-cannon.png      # proyectil animado
│  │  ├─ invaders/              # 4 tipos de nave invasora × 3 cuadros (32x32)
│  │  └─ defense/               # edificios que defendés (horno animado, tanque, reactor, refinería)
│  ├─ assets/fruit-slash/ # Frutas del juego 1 (pack "Fruits Asset", 16x16 estilo 8 bits)
│  └─ vendor/tasks-vision/# Librería MediaPipe Tasks Vision (local)
└─ data/pixel-arcade.db   # (se genera sola; ignorada por git)
```

## Créditos de arte

- **Nave del jugador (Space Nose)**: pack *Void – MainShip* de **Foozle**
  (<https://foozle.io>, comisionado a Baldur). Licencia **CC0**: uso libre,
  modificación permitida, sin atribución obligatoria — el crédito queda acá
  igual por cariño al pixel art.
- **Naves invasoras (Space Nose)**: pack *spaceships (32x32)* incluido en el
  proyecto (`spaceships(32x32)PACK/`): 5 diseños × 3 cuadros, en versión naranja
  y blanca. El juego usa 4 de ellos con jerarquía élite arriba → grunts abajo.
- **Edificios que defendés (Space Nose)**: pack *factory* provisto por el
  proyecto (`factory.rar`): horno (animado), tanque de almacenamiento, reactor
  y refinería. Cada edificio se agrieta y se destruye celda a celda con los
  impactos, igual que los búnkeres clásicos.
- **Frutas (Fruit Slash)**: pack *Fruits Asset* provisto por el proyecto
  (13 frutas de 16×16 con contorno negro, estilo 8 bits). El juego las usa
  todas con puntaje según dificultad: arándano y cereza (25 pts) hasta
  naranja, banana, coco y granada (10 pts).
- **Bomba (Fruit Slash)**: pack *Lit Bomb* (variante `fire`) provisto por el
  proyecto: cuerpo con 4 poses de vaivén, llama de mecha a 10 cuadros/s y
  brillo aditivo rojo pulsante — todo animado en tiempo real según la
  documentación del pack.
- **Fondo de la home**: `public/assets/bg/arcade-room.png`, imagen pixel art de
  la sala arcade incluida en el proyecto (se usa con degradado para mantener
  el contraste del texto).
- **Pixi (mascota)**: sprite original dibujado con SVG y animado con CSS, sin
  assets externos. Saluda, parpadea, salta y festeja según el contexto.
- Todo el resto de los gráficos se generan con código (canvas/SVG) en este repo.

## Sonido

Música 8 bits generada en vivo (Web Audio API) y efectos para cortar, explotar,
perder vidas, subir de nivel, misiles y game over. El botón de parlante en la
barra superior activa/silencia todo; la preferencia se guarda en el navegador.

## Accesibilidad y extras

- Diseño responsive (PC, tablet, celular) con `clamp()` y breakpoints.
- Soporte de `prefers-reduced-motion`.
- Navegación por teclado en menús y exportación CSV para docentes.
- Sin emojis en la interfaz: todo es pixel art en SVG/canvas.
- `Cache-Control: no-cache` para el código (las actualizaciones se ven siempre);
  los modelos pesados se cachean 24 h.

## Solución de problemas

| Problema | Solución |
|---|---|
| "La cámara solo funciona en localhost o por HTTPS" | Usá `http://localhost:3000` en la PC, o `npm run start:https` + `https://IP:3443`, o el flag de Chrome. |
| El navegador pide permiso cada vez | El permiso se otorga por origen; aceptalo una vez y queda guardado. |
| "No se detectó ninguna cámara" | Revisá que esté conectada/habilitada; cerrá otras apps que la usen (Zoom, Meet…). |
| "Permiso de cámara denegado" | Candado en la barra de direcciones → Cámara → Permitir → recargá. |
| La nave "salta" | Mejorá la luz frontal; evitá contraluz; centrá la cara/mano en la vista previa y hacé bien la calibración. |
| La feria usa otra red/IP | Actualizá la regla de Firewall al puerto 3000/3443 con la nueva IP. |
