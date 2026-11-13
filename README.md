# PIXEL ARCADE

Máquina recreativa retro (años 80/90) hecha para la **Feria de Informática**.
Los estudiantes se registran, juegan tres títulos originales **controlados con la
cámara web y la voz** y compiten en un **ranking general compartido** entre todos
los dispositivos de la red.

Estética: pixel art · neón · CRT · tipografía *Press Start 2P* · sonido 8 bits.

## Juegos incluidos

| Juego | Cómo se controla | Descripción |
|---|---|---|
| **FRUIT SLASH** | **Dedo índice** frente a la cámara (MediaPipe Hand Landmarker) | Cortá frutas que saltan por el aire. Esquivá las bombas (−1 vida). 75 segundos, niveles progresivos y combos. |
| **SPACE NOSE** | **Nariz** para mover la nave + **disparo automático** (MediaPipe Face Landmarker) | Shooter de oleadas estilo Space Invaders: 4 filas de invasores, **edificios de fábrica destruibles** que defendés, OVNI con puntaje bonus. El cañón dispara solo: concentrate en pilotar. |
| **ANIMAL CROSSING** | **La voz** (micrófono): decí **«AVANZA»** y la gallina da un paso | ¡CRUZA LA AUTOPISTA! Una palabra = un casillero. Esquivá autos, camiones, bondis y motos. |

**La cámara es obligatoria** en Fruit Slash y Space Nose; **el micrófono es
obligatorio** en Animal Crossing. No existen controles alternativos de mouse o
teclado: la consigna del proyecto exige control real por cámara/voz, con
permiso explícito, vista previa, calibración obligatoria antes de cada partida,
y sin almacenar ni grabar imágenes, videos ni audio del jugador.

## Requisitos

- **Node.js 18 o superior** (probado con Node 24). Sin dependencias nativas:
  la base SQLite usa el módulo integrado `node:sqlite`.
- **Una webcam** por cabina/puesto de juego y **un micrófono** para Animal Crossing.
- **Contexto seguro para cámara y micrófono**: `localhost` o **HTTPS**.
  - En la misma PC donde corre el servidor: `http://localhost:3000` funciona perfecto.
  - Desde otros dispositivos de la red (tablets/celulares/otras PCs): hace falta
    HTTPS (ver más abajo) o el flag de Chrome `#unsafely-treat-insecure-origin-as-secure`.
- **Navegador para el control por voz**: Google Chrome o Microsoft Edge
  (usan la Web Speech API). Firefox y Safari no lo soportan y el juego lo avisa.
  El reconocimiento de voz del navegador **requiere conexión a internet**.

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

## Cómo funciona el control por cámara

### Flujo de cada partida (igual para los dos juegos)

1. El jugador toca **JUGAR** → se abre el modal **CONTROL POR CÁMARA**
   (qué va a hacer + aviso de privacidad).
2. Toca **ACTIVAR CÁMARA** → el navegador pide permiso (una sola vez).
3. Se carga el modelo de MediaPipe **local** (`/models/*.task`, sin internet)
   y aparece la **vista previa** en la esquina inferior del juego con los
   puntos de tracking en vivo.
4. **CALIBRACIÓN OBLIGATORIA** (cada partida):
   - *Fruit Slash*: tocá los **5 objetivos** con la punta del dedo índice
     (mantené el contacto medio segundo por objetivo).
   - *Space Nose*: mirá con la **nariz** los **4 objetivos** en pantalla
     (aguantá medio segundo en cada uno). El juego mide tu rango real de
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
- **Calibración obligatoria**: al mirar los 4 objetivos, la app mide tu rango
  real de movimiento y mapea la nave a tu zona de comodidad.
- Oleadas infinitas de invasores, búnkeres destructibles, OVNI bonus,
  3 vidas, niveles que aceleran la formación y el clásico compás de invasión
  que acelera a medida que caen los invasores.

### ANIMAL CROSSING — control por voz (micrófono)

El control es **exclusivamente por voz**: la gallina avanza un casillero cada
vez que el jugador dice **«AVANZA»**. No hay teclado, mouse, botones ni flechas
para moverse.

- **Un «avanza» = un paso.** Si el jugador no habla, la gallina se queda quieta.
- **«Avanza, avanza» = dos pasos.** La partida encola hasta dos saltos seguidos
  para que el cruce se sienta continuo; una sola palabra nunca dispara
  movimientos repetidos o descontrolados (deduplicación por resultado +
  enfriamiento de 90 ms).
- **Reacción inmediata**: se dispara apenas el transcriptor entrega la palabra,
  incluso a medias («ava…», «avan…», «avanz…»), sin esperar a que el jugador
  termine de decirla ni a que haya silencio. Al completar la palabra no se
  repite el paso.
- **Reconocimiento en tiempo real**: se usa la **Web Speech API** del navegador
  (`SpeechRecognition` / `webkitSpeechRecognition`) en modo continuo con
  resultados intermedios, así reacciona mientras el jugador habla, sin botones
  durante la partida. Si el navegador corta la escucha por silencio, se
  reinicia en el acto (0 ms). Cuando el navegador soporta reconocimiento
  **local** (`processLocally`), se usa ese modo para no depender de la nube y
  responder más rápido; si falla, vuelve solo al servicio normal. El micrófono
  se activa al abrir el juego (o con el botón **ACTIVAR MICRÓFONO**) y se apaga
  al salir o en GAME OVER.
- **Variantes aceptadas**: `avanza`, `avanzar`, `avanzate` (con o sin acento),
  y se ignoran negaciones como «no avanza». Si el transcriptor separa la
  palabra («a vanza»), también se reconoce.
- **Idioma**: español (`es-AR` con respaldo automático a `es-ES`).
- **Indicadores en pantalla**: el HUD y el cartel del micrófono muestran
  `ESCUCHANDO…`, `TE ESCUCHO…` o `¡AVANZA!` según el estado, además de la
  última frase transcripta.
- **Requisitos**: Google Chrome o Microsoft Edge, contexto seguro
  (`localhost` o HTTPS) y **conexión a internet** (el reconocimiento usa el
  servicio de voz del navegador). Firefox/Safari muestran un error claro y no
  permiten jugar.
- **Puntuación**: +1 por casillero, +10 por calle cruzada completa. Se guarda
  con el animal `chicken` (compatibilidad con partidas viejas) y aparece en el
  ranking general y en la pestaña ANIMAL CROSSING.
- **Privacidad del audio**: el audio lo procesa el servicio de reconocimiento
  del navegador; la app no graba, no almacena ni envía audio a su propio
  servidor. Los audios de referencia de `public/assets/sounds/` son legado y ya
  no se usan.

### Privacidad (garantías del sistema)
- **No se graba, almacena ni transmite ningún frame, imagen o video.**
  Los frames del `<video>` se procesan en memoria y se descartan.
- No hay `MediaRecorder`, ni canvas-captura para disco, ni envío de datos
  a ningún servidor (los únicos datos que viajan son **nombre, curso y puntaje**).
- Al salir del juego o en GAME OVER, **la cámara se apaga por completo**
  (`track.stop()` en todos los tracks). El micrófono se apaga igual.
- Sin cámara o con permiso denegado, el juego **no arranca** (por consigna);
  se muestra el motivo en pantalla con instrucciones para habilitarla.

## Ranking y récords

- **GENERAL**: suma de la **mejor marca** del jugador en cada juego.
- **FRUIT SLASH / SPACE NOSE**: mejor puntaje individual.
- **SALÓN DE LA FAMA**: campeón de cada juego, campeón general, jugador más
  activo + totales de la feria.
- El puntaje se guarda solo al terminar cada partida
  (`POST /api/scores`), asociado a nombre y curso.
- Un mismo nombre + curso recupera siempre el mismo jugador
  (el ranking no se fragmenta si alguien vuelve otro día).

### Exportar resultados (docentes)

Descargá todas las partidas en CSV desde el ícono de descarga en la sección
de ranking, o directo: **http://localhost:3000/api/export.csv**

### Base de datos

SQLite en `data/pixel-arcade.db` (se crea sola). Para empezar de cero,
apagá el servidor y borrá ese archivo (¡pierde el ranking!).
Si la base viene de una versión vieja con el juego `space-pixel`, el servidor
la **migra sola** a `space-nose` al arrancar.

## Estructura

```
├─ server.js              # Express + node:sqlite (API REST, estáticos, HTTPS opcional)
├─ package.json
├─ public/
│  ├─ index.html          # Pantallas: registro → home → juegos (+ modales cámara/game over)
│  ├─ css/style.css       # Neón, CRT, scanlines, responsive
│  ├─ js/
│  │  ├─ starfield.js     # Fondo animado de estrellas y píxeles
│  │  ├─ audio.js         # Música chiptune + SFX (Web Audio API)
│  │  ├─ api.js           # Cliente de la API
│  │  ├─ ranking.js       # Ranking y Salón de la Fama
│  │  ├─ camera.js        # Cámara: permiso, MediaPipe, vista previa espejada
│  │  ├─ voice.js         # Micrófono: reconocimiento de voz «AVANZA» (Web Speech API)
│  │  ├─ fruit-slash.js   # Juego 1 (dedo índice)
│  │  ├─ space-nose.js    # Juego 2 (nariz + disparo automático)
│  │  ├─ animal-crossing.js# Juego 3 (voz «AVANZA» + autopista)
│  │  └─ app.js           # Sesión, navegación, flujo cámara → calibración → juego
│  ├─ models/             # Modelos MediaPipe LOCALES (sin CDN)
│  │  ├─ hand_landmarker.task
│  │  └─ face_landmarker.task
│  ├─ assets/space-nose/  # Naves del juego 2 (packs locales)
│  │  ├─ hull-full.png · hull-slight.png · hull-very.png · hull-damaged.png
│  │  ├─ engine-powering.png    # llama animada del motor
│  │  ├─ shield-invincible.png  # escudo post-impacto
│  │  ├─ bullet-cannon.png      # proyectil animado
│  │  ├─ invaders/              # 4 tipos de nave invasora × 3 cuadros (32x32)
│  │  └─ defense/               # edificios que defendés (horno animado, tanque, reactor, refinería)
│  ├─ assets/fruit-slash/ # Frutas del juego 1 (pack "Fruits Asset", 16x16 estilo 8 bits)
│  └─ vendor/tasks-vision/# Librería MediaPipe Tasks Vision (local)
└─ data/pixel-arcade.db   # (se genera sola)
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
