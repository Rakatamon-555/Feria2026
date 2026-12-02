/* ══════════════════════════════════════════════════════════
   PIXEL ARCADE — Pixi, la mascota virtual
   Un sprite original de 8 bits que acompaña al jugador:
   saluda, flota, parpadea, salta y festeja los récords.
   El diseño es único y se reutiliza en todas las secciones.
   ══════════════════════════════════════════════════════════ */
window.Mascot = (function () {
  'use strict';

  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // Consejos que Pixi va rotando en el menú principal.
  const TIPS = [
    'FRUIT SLASH: cortá las frutas con el dedo índice. ¡Y no toques las bombas!',
    'SPACE NOSE: mové la nariz para esquivar y disparar. Las oleadas no se detienen.',
    'Quedate quieto en la calibración: así la cámara te sigue mucho mejor.',
    'Ponete de frente a la cámara y con buena luz: se nota en el primer intento.',
    'Jugá las dos veces: cada partida suma puntos al ranking general.',
  ];

  const ENCOURAGE = [
    '¡Casi! La próxima seguro la rompés.',
    'No aflojes: cada partida te hace mejor.',
    'Eso fue calentamiento. ¡Dale otra!',
    'Los récords se baten insistiendo. ¡Vamos!',
  ];

  const instances = new Map();
  let uid = 0;
  let tipIndex = 0;
  let encourageIndex = 0;

  // ── Sprite: un solo diseño, siempre igual ──────────────────────
  function sprite() {
    const gid = 'px-grad-' + (++uid);
    return [
      '<svg class="px-svg" viewBox="0 0 64 64" aria-hidden="true" focusable="false" shape-rendering="crispEdges">',
      '  <defs>',
      '    <linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">',
      '      <stop offset="0%" stop-color="#b6f2ff"/>',
      '      <stop offset="30%" stop-color="#05f1ff"/>',
      '      <stop offset="66%" stop-color="#4a7cf5"/>',
      '      <stop offset="100%" stop-color="#b537f5"/>',
      '    </linearGradient>',
      '  </defs>',

      // halo y sombra
      '  <ellipse class="px-glow" cx="32" cy="59" rx="19" ry="4.5" fill="#05f1ff" opacity="0.30"/>',
      '  <ellipse class="px-shadow" cx="32" cy="59.5" rx="11" ry="2.6" fill="#05051a" opacity="0.55"/>',

      // aletas laterales
      '  <path d="M12 22 H7 V28 H5 V33 H12 Z" fill="#b537f5" stroke="#080818" stroke-width="1.5"/>',
      '  <path d="M52 22 H57 V28 H59 V33 H52 Z" fill="#b537f5" stroke="#080818" stroke-width="1.5"/>',

      // antena + estrella
      '  <rect x="30" y="7" width="4" height="9" fill="#7fd7ff"/>',
      '  <g class="px-star">',
      '    <rect x="30" y="0" width="4" height="2" fill="#ff2bd6"/>',
      '    <rect x="28" y="2" width="8" height="2" fill="#ff2bd6"/>',
      '    <rect x="26" y="4" width="12" height="2" fill="#b537f5"/>',
      '    <rect x="28" y="6" width="8" height="2" fill="#ff2bd6"/>',
      '    <rect x="30" y="8" width="4" height="2" fill="#ff2bd6"/>',
      '  </g>',

      // brazos
      '  <g class="px-arm px-arm-l">',
      '    <rect x="6" y="33" width="6" height="7" fill="#7fd7ff"/>',
      '    <rect x="3" y="39" width="9" height="6" fill="#b537f5"/>',
      '    <rect x="5" y="41" width="3" height="2" fill="#ff2bd6"/>',
      '  </g>',
      '  <g class="px-arm px-arm-r">',
      '    <rect x="52" y="33" width="6" height="7" fill="#7fd7ff"/>',
      '    <rect x="52" y="39" width="9" height="6" fill="#b537f5"/>',
      '    <rect x="56" y="41" width="3" height="2" fill="#ff2bd6"/>',
      '  </g>',

      // pies
      '  <rect x="19" y="50" width="8" height="6" fill="#8a1fd0"/>',
      '  <rect x="37" y="50" width="8" height="6" fill="#8a1fd0"/>',
      '  <rect x="19" y="54" width="8" height="2" fill="#5a0f8a"/>',
      '  <rect x="37" y="54" width="8" height="2" fill="#5a0f8a"/>',

      // cuerpo
      '  <path d="M20 14 H44 V18 H48 V22 H52 V42 H48 V46 H44 V50 H20 V46 H16 V42 H12 V22 H16 V18 H20 Z"',
      '        fill="url(#' + gid + ')" stroke="#080818" stroke-width="2"/>',
      '  <rect x="22" y="16" width="7" height="2" fill="#e6feff" opacity="0.7"/>',
      '  <rect x="16" y="24" width="2" height="8" fill="#e6feff" opacity="0.35"/>',
      '  <rect x="24" y="43" width="16" height="4" fill="#7fd7ff" opacity="0.45"/>',
      '  <rect x="30" y="44" width="4" height="2" fill="#e6feff" opacity="0.9"/>',

      // visor
      '  <path d="M19 23 H45 V27 H48 V37 H45 V41 H19 V37 H16 V27 H19 Z" fill="#08081f" stroke="#1d1d4d" stroke-width="2"/>',

      // ojos
      '  <g class="px-eyes">',
      '    <rect x="22" y="27" width="7" height="7" fill="#05f1ff"/>',
      '    <rect x="24" y="29" width="3" height="3" fill="#ffffff"/>',
      '    <rect x="35" y="27" width="7" height="7" fill="#05f1ff"/>',
      '    <rect x="37" y="29" width="3" height="3" fill="#ffffff"/>',
      '  </g>',

      // sonrisa
      '  <g class="px-mouth" fill="#7fd7ff">',
      '    <rect x="28" y="36" width="2" height="2"/>',
      '    <rect x="30" y="38" width="4" height="2"/>',
      '    <rect x="34" y="36" width="2" height="2"/>',
      '  </g>',

      // destellos (solo al celebrar)
      '  <g class="px-sparkles" fill="#ffe600">',
      '    <rect x="4" y="10" width="4" height="4"/>',
      '    <rect x="56" y="8" width="4" height="4"/>',
      '    <rect x="2" y="44" width="4" height="4"/>',
      '    <rect x="58" y="42" width="4" height="4"/>',
      '    <rect x="14" y="2" width="4" height="4"/>',
      '    <rect x="48" y="0" width="4" height="4"/>',
      '  </g>',
      '</svg>',
    ].join('\n');
  }

  // ── Construcción de una instancia ─────────────────────────────
  function mount(host) {
    const name = host.dataset.pixelMascot;
    if (!name || instances.has(name)) return;

    const mode = host.dataset.pxMode || 'normal';

    const root = document.createElement('div');
    root.className = 'px-companion px-mode-' + mode;
    root.dataset.pxFor = name;

    const mascot = document.createElement('div');
    mascot.className = 'px-mascot';
    mascot.setAttribute('aria-hidden', 'true');
    mascot.innerHTML = '<div class="px-float"><div class="px-bob">' + sprite() + '</div></div>';

    const bubble = document.createElement('div');
    bubble.className = 'px-bubble';

    const label = document.createElement('span');
    label.className = 'px-name';
    label.setAttribute('aria-hidden', 'true');
    label.textContent = 'PIXI';

    const text = document.createElement('span');
    text.className = 'px-bubble-text';
    text.setAttribute('role', 'status');
    text.setAttribute('aria-live', 'polite');

    const caret = document.createElement('span');
    caret.className = 'px-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '\u258C';

    bubble.appendChild(label);
    bubble.appendChild(text);
    bubble.appendChild(caret);

    root.appendChild(mascot);
    root.appendChild(bubble);

    host.textContent = '';
    host.classList.add('px-host');
    host.appendChild(root);

    instances.set(name, {
      name: name,
      mode: mode,
      root: root,
      mascot: mascot,
      bubble: bubble,
      text: text,
      typeTimer: null,
      hideTimer: null,
      emoteTimer: null,
    });
  }

  function inst(name) {
    return instances.get(name) || null;
  }

  // ── Hablar (con efecto máquina de escribir) ───────────────────
  function say(name, message, opts) {
    const it = inst(name);
    if (!it || !message) return;
    const o = opts || {};

    clearInterval(it.typeTimer);
    clearTimeout(it.hideTimer);
    it.bubble.classList.add('is-on');

    const fast = REDUCED || o.instant || o.typing === false;
    if (fast) {
      it.text.textContent = message;
    } else {
      it.text.textContent = '';
      let i = 0;
      it.typeTimer = setInterval(function () {
        i += 1;
        it.text.textContent = message.slice(0, i);
        if (i >= message.length) {
          clearInterval(it.typeTimer);
          it.typeTimer = null;
        }
      }, 16);
    }

    if (o.duration) {
      it.hideTimer = setTimeout(function () { hide(name); }, o.duration + (fast ? 0 : message.length * 16));
    }
  }

  function hide(name) {
    const it = inst(name);
    if (!it) return;
    clearTimeout(it.hideTimer);
    it.bubble.classList.remove('is-on');
    it.text.textContent = '';
  }

  // ── Emociones ─────────────────────────────────────────────────
  function emote(name, kind) {
    const it = inst(name);
    if (!it || REDUCED) return;
    const cls = 'is-' + kind;
    it.mascot.classList.remove('is-jump', 'is-celebrate', 'is-sad', 'is-waving');
    void it.mascot.offsetWidth; // reinicia las animaciones
    it.mascot.classList.add(cls);
    clearTimeout(it.emoteTimer);
    const ms = kind === 'celebrate' ? 1700 : kind === 'sad' ? 1600 : 1200;
    it.emoteTimer = setTimeout(function () { it.mascot.classList.remove(cls); }, ms);
  }

  // ── API pública ───────────────────────────────────────────────
  function init() {
    document.querySelectorAll('[data-pixel-mascot]').forEach(mount);
  }

  return {
    init: init,

    say: say,
    hide: hide,
    emote: emote,

    /** Saludo inicial en la pantalla de registro. */
    greetRegister: function () {
      say('register', '¡Hola! Soy Pixi, tu compañero arcade. Escribe tu nombre y empecemos la partida.', { typing: true });
      emote('register', 'wave');
    },

    /** Bienvenida personalizada al entrar al menú. */
    welcome: function (playerName) {
      const first = String(playerName || '').trim().split(/\s+/)[0] || 'jugador';
      say('menu', '¡Bienvenido, ' + first + '! Elegí un juego y sumá puntos para el ranking.', { typing: true });
      emote('menu', 'wave');
      emote('menu', 'jump');
    },

    /** Rota un consejo en el menú principal. */
    tip: function () {
      say('menu', TIPS[tipIndex % TIPS.length]);
      tipIndex += 1;
    },

    /** Reacción al subir de nivel dentro de una partida. */
    cheer: function (game, level) {
      const name = 'cheer-' + game;
      const it = inst(name);
      if (!it) return;
      it.root.classList.add('is-visible');
      say(name, '¡NIVEL ' + level + '! Seguí así.', { instant: true });
      emote(name, 'celebrate');
      clearTimeout(it.hideTimer);
      it.hideTimer = setTimeout(function () {
        hide(name);
        it.root.classList.remove('is-visible');
      }, 2400);
    },

    /** Reacción al terminar la partida. kind: record | best | good | lose */
    gameOver: function (kind, score) {
      const pts = Number(score) || 0;
      if (kind === 'record') {
        say('gameover', '¡RÉCORD MUNDIAL! ' + pts.toLocaleString('es-AR') + ' puntos. Sos una leyenda del arcade.', { typing: true });
        emote('gameover', 'celebrate');
      } else if (kind === 'best') {
        say('gameover', '¡Nueva marca personal! ' + pts.toLocaleString('es-AR') + ' puntos. Vas directo al podio.', { typing: true });
        emote('gameover', 'celebrate');
      } else if (kind === 'good') {
        say('gameover', '¡Gran partida! ' + pts.toLocaleString('es-AR') + ' puntos. Estás cada vez más cerca del récord.', { typing: true });
        emote('gameover', 'jump');
      } else {
        const msg = ENCOURAGE[encourageIndex % ENCOURAGE.length];
        encourageIndex += 1;
        say('gameover', msg, { typing: true });
        emote('gameover', 'sad');
      }
    },
  };
})();
