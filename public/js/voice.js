/* ══════════════════════════════════════════════════════════
   PIXEL ARCADE — Voice: reconocimiento de la palabra «AVANZA»
   (Web Speech API del navegador, escucha continua)

   Ya no clasifica sonidos de animales: transcribe lo que dice
   el jugador y busca el comando «avanza». Funciona en tiempo
   real, sin botones durante la partida.

   - continuous + interimResults: reacciona mientras hablás.
   - Deduplicación por resultado + enfriamiento: una sola palabra
     no puede disparar movimientos repetidos.
   - «avanza, avanza» cuenta dos pasos (la partida los encola).
   - Auto-reinicio si el servicio de voz corta por silencio.
   - Requiere Chrome/Edge y contexto seguro (localhost o HTTPS).
   ══════════════════════════════════════════════════════════ */
window.Voice = (function () {
  'use strict';

  const CONTROL_WORD = 'AVANZA';
  const DEFAULT_LANG = 'es-AR';
  const FALLBACK_LANG = 'es-ES';
  const COOLDOWN_MS = 90;       // separación mínima entre comandos distintos
  const MAX_STEPS = 2;          // «avanza avanza» = 2 pasos como máximo
  const PARTIAL_MIN = 3;        // «ava…» ya cuenta (respuesta inmediata)
  const START_TIMEOUT_MS = 8000;
  const RESTART_MS = 0;         // reanuda la escucha en el acto
  const RETRY_MS = 1200;

  // Etiquetas usadas por el ranking (incluye animales de partidas viejas).
  const ANIMALS = {
    chicken: { label: 'GALLINA' },
    cow:     { label: 'VACA' },
    sheep:   { label: 'OVEJA' },
    duck:    { label: 'PATO' },
  };

  // Palabras que aceptamos como comando. «avanzá» se normaliza a «avanza».
  const TRIGGERS = new Set(['avanza', 'avanzar', 'avanzate']);
  const NEGATIONS = new Set(['no', 'nunca', 'jamas', 'sin', 'tampoco']);

  let recognition = null;
  let running = false;
  let listening = false;
  let speechActive = false;
  let callback = null;
  let lang = DEFAULT_LANG;

  let mutedUntil = 0;
  let pulseUntil = 0;
  let lastTriggerAt = -1e9;
  let lastHeard = '';
  let lastHeardAt = 0;
  let lastError = '';

  let startWaiter = null;
  let restartTimer = 0;
  let firedByResult = new Map();

  // ── Utilidades de texto ─────────────────────────────────────────
  function normalizeText(text) {
    return String(text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')  // quita acentos: «avanzá» → «avanza»
      .replace(/[^a-z\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function countCommands(text) {
    const norm = normalizeText(text);
    if (!norm) return 0;
    const tokens = norm.split(' ').filter(Boolean);
    let count = 0;
    for (let i = 0; i < tokens.length; i++) {
      const prev = tokens[i - 1];
      if (prev && NEGATIONS.has(prev)) continue;
      const token = tokens[i];
      const isLast = i === tokens.length - 1;
      if (TRIGGERS.has(token)) { count++; continue; }
      // Respuesta inmediata: el transcriptor entrega la palabra a medias
      // («avan», «avanz») mientras el jugador todavía la está diciendo.
      // Solo vale para el último token, que es el que está en curso.
      if (isLast && token.length >= PARTIAL_MIN
        && token !== 'avanza' && 'avanza'.startsWith(token)) {
        count++;
        continue;
      }
      // El reconocedor a veces separa «a vanza»: unimos dos tokens.
      if (i + 1 < tokens.length && TRIGGERS.has(token + tokens[i + 1])) {
        count++;
        i++;
      }
    }
    return count;
  }

  function parse(text) {
    return { normalized: normalizeText(text), count: countCommands(text) };
  }

  // ── Errores ─────────────────────────────────────────────────────
  function isSupported() {
    if (typeof window === 'undefined') return false;
    return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  function isSecure() {
    return typeof window !== 'undefined' && !!window.isSecureContext;
  }

  function makeError(code, friendly) {
    const err = new Error(code);
    err.name = code;
    err.friendly = friendly;
    return err;
  }

  function describeError(err) {
    if (err && err.friendly) return err.friendly;
    const code = (err && (err.error || err.name || err.message)) || '';
    if (!isSupported()) {
      return 'Este navegador no soporta reconocimiento de voz. Usá Google Chrome o Microsoft Edge.';
    }
    if (!isSecure()) {
      return 'El micrófono solo funciona en localhost o por HTTPS. Entrá por https://<IP>:3443 y aceptá el certificado.';
    }
    if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'NotAllowedError') {
      return 'Permiso de micrófono denegado. Habilitalo en el candado de la barra de direcciones y reintentá.';
    }
    if (code === 'audio-capture') return 'No se detectó ningún micrófono.';
    if (code === 'network') {
      return 'El reconocimiento de voz necesita conexión a internet (Chrome/Edge usan el servicio de voz del navegador).';
    }
    if (code === 'language-not-supported') {
      return 'El idioma español no está disponible en el reconocimiento de voz de este navegador.';
    }
    return 'No se pudo activar el reconocimiento de voz. ' + (code || '');
  }

  // ── Ciclo de vida del reconocedor ───────────────────────────────
  function settleStart(ok, err) {
    const waiter = startWaiter;
    if (!waiter) return;
    startWaiter = null;
    clearTimeout(waiter.timer);
    if (ok) waiter.resolve(true);
    else waiter.reject(err || makeError('start-failed', 'No se pudo iniciar el reconocimiento.'));
  }

  // ── Reconocimiento local (cuando el navegador lo soporta) ───────
  // Chrome puede procesar el audio en el propio equipo en vez de mandarlo
  // al servicio en la nube. Eso recorta la latencia de forma notoria.
  // Si no está disponible, seguimos con el servicio normal.
  let localState = 'unknown';   // unknown | ready | no

  async function probeOnDevice() {
    if (localState !== 'unknown') return localState === 'ready';
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR || typeof SR.available !== 'function') {
      localState = 'no';
      return false;
    }
    try {
      const status = await SR.available({ langs: [lang], processLocally: true });
      localState = status === 'available' ? 'ready' : 'no';
    } catch (_) {
      localState = 'no';
    }
    return localState === 'ready';
  }

  function createRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new SR();
    rec.lang = lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    if (localState === 'ready') {
      try { rec.processLocally = true; } catch (_) { /* sin soporte */ }
    }

    rec.onstart = () => {
      listening = true;
      speechActive = false;
      lastError = '';
      settleStart(true);
    };
    rec.onaudiostart = () => { listening = true; };
    rec.onaudioend = () => { listening = false; };
    rec.onspeechstart = () => { speechActive = true; };
    rec.onspeechend = () => { speechActive = false; };
    rec.onresult = handleResult;
    rec.onerror = handleError;
    rec.onend = handleEnd;
    recognition = rec;
    return rec;
  }

  function scheduleRestart(ms) {
    if (!running || restartTimer) return;
    restartTimer = setTimeout(() => {
      restartTimer = 0;
      if (!running) return;
      if (isMuted()) { scheduleRestart(300); return; }
      // Al reiniciar, los índices de resultado vuelven a 0: limpiamos el
      // registro de comandos ya disparados para no bloquear los nuevos.
      firedByResult.clear();
      try {
        if (!recognition) createRecognition();
        recognition.start();
      } catch (err) {
        if (err && err.name === 'InvalidStateError') {
          // Todavía se está cerrando: reintentamos en el próximo tick para
          // no quedarnos sordos, salvo que ya esté escuchando.
          if (!listening) scheduleRestart(20);
          return;
        }
        lastError = describeError(err);
        scheduleRestart(RETRY_MS);
      }
    }, ms == null ? RESTART_MS : ms);
  }

  function handleEnd() {
    listening = false;
    speechActive = false;
    if (!running) return;
    scheduleRestart(isMuted() ? 500 : RESTART_MS);
  }

  function handleError(event) {
    const code = (event && event.error) || 'unknown';
    if (code === 'no-speech' || code === 'aborted') return;

    // Si el modo local falla, volvemos al servicio en la nube sin cortar
    // el juego: la optimización nunca debe dejar al jugador sin micrófono.
    if (localState === 'ready') {
      localState = 'no';
      destroyRecognition();
      scheduleRestart(0);
      return;
    }

    if (code === 'language-not-supported' && lang !== FALLBACK_LANG) {
      lang = FALLBACK_LANG;
      if (recognition) { try { recognition.lang = lang; } catch (_) { /* sin soporte */ } }
      scheduleRestart(120);
      return;
    }

    if (code === 'network') {
      lastError = describeError({ name: 'network' });
      // Si todavía no arrancó, falla el inicio; si ya estaba jugando, reintenta.
      if (startWaiter) {
        running = false;
        destroyRecognition();
        settleStart(false, makeError('network', lastError));
      }
      return;
    }

    if (code === 'not-allowed' || code === 'service-not-allowed' || code === 'audio-capture') {
      lastError = describeError({ name: code });
      running = false;
      destroyRecognition();
      settleStart(false, makeError(code, lastError));
      return;
    }

    lastError = describeError({ name: code });
    // Errores raros: no matamos la partida, reintentamos al cerrar el evento.
  }

  function destroyRecognition() {
    if (!recognition) return;
    const rec = recognition;
    recognition = null;
    rec.onstart = rec.onaudiostart = rec.onaudioend = null;
    rec.onspeechstart = rec.onspeechend = null;
    rec.onresult = rec.onerror = rec.onend = null;
    try { rec.abort(); } catch (_) { /* ya detenido */ }
  }

  // ── Comandos ────────────────────────────────────────────────────
  function handleResult(event) {
    if (!running || isMuted()) return;
    const now = performance.now();
    const base = event.resultIndex || 0;
    let fired = 0;

    // Limpia resultados viejos para que el mapa no crezca sin límite.
    for (const key of firedByResult.keys()) {
      if (key < base - 8) firedByResult.delete(key);
    }

    for (let i = base; i < event.results.length; i++) {
      const result = event.results[i];
      const alt = result && result[0];
      if (!alt) continue;
      const text = String(alt.transcript || '').trim();
      if (!text) continue;

      lastHeard = text;
      lastHeardAt = now;

      const count = countCommands(text);
      if (!count) continue;

      const prev = firedByResult.get(i) || 0;
      if (count <= prev) continue;
      // Un mismo comando no se repite por eventos intermedios/finales.
      // El enfriamiento solo frena resultados nuevos, no los pasos extra
      // que agrega la misma frase («avanza, avanza»).
      if (prev === 0 && fired === 0 && now - lastTriggerAt < COOLDOWN_MS) continue;

      const steps = Math.min(count - prev, MAX_STEPS - fired);
      if (steps <= 0) continue;

      firedByResult.set(i, count);
      fired += steps;
      lastTriggerAt = now;
      pulseUntil = now + 450;

      if (callback) {
        callback({
          command: 'advance',
          count: steps,
          transcript: text,
          confidence: typeof alt.confidence === 'number' ? alt.confidence : 0,
        });
      }
    }
  }

  // ── API pública ─────────────────────────────────────────────────
  // Un solo arranque a la vez: si dos pantallas piden el micrófono
  // (abrir el juego y tocar JUGAR), comparten la misma promesa.
  let startPromise = null;

  function start(cb) {
    if (cb) callback = cb;
    if (startPromise) return startPromise;
    if (running && !startWaiter) return Promise.resolve(true);
    if (startWaiter) return startWaiter.promise;
    startPromise = doStart().finally(() => { startPromise = null; });
    return startPromise;
  }

  async function doStart() {
    if (!isSupported()) {
      throw makeError('speech-no-soportado',
        'Este navegador no soporta reconocimiento de voz. Usá Google Chrome o Microsoft Edge.');
    }
    if (!isSecure()) {
      throw makeError('contexto-inseguro', describeError({ name: 'insecure' }));
    }

    // Intención de escuchar: si llaman a stop() mientras se comprueba el
    // modo local, el arranque se aborta y el micrófono no queda encendido.
    running = true;
    lastError = '';
    lastHeard = '';
    lastHeardAt = 0;
    firedByResult.clear();

    // Comprobación local y rápida: si el navegador puede reconocer sin
    // internet, lo usamos (menos latencia). Si no, seguimos igual.
    await probeOnDevice();
    if (!running) throw makeError('stopped', 'Reconocimiento detenido.');

    const waiter = {};
    waiter.promise = new Promise((resolve, reject) => {
      waiter.resolve = resolve;
      waiter.reject = reject;
    });
    waiter.timer = setTimeout(() => settleStart(true), START_TIMEOUT_MS);
    startWaiter = waiter;

    try {
      if (!recognition) createRecognition();
      recognition.start();
    } catch (err) {
      running = false;
      destroyRecognition();
      settleStart(false, err);
    }
    return waiter.promise;
  }

  function stop() {
    running = false;
    listening = false;
    speechActive = false;
    clearTimeout(restartTimer);
    restartTimer = 0;
    firedByResult.clear();
    settleStart(false, makeError('stopped', 'Reconocimiento detenido.'));
    destroyRecognition();
    lastError = '';
    lastHeard = '';
    lastHeardAt = 0;
  }

  function isActive() { return running; }

  function getLevel() {
    if (!running) return 0;
    const now = performance.now();
    if (now < pulseUntil) return 1;
    if (speechActive) return 0.62 + 0.22 * Math.sin(now / 90);
    if (listening) return 0.16 + 0.06 * Math.sin(now / 420);
    return 0.05;
  }

  function getState() {
    if (!running) return 'off';
    if (lastError) return 'error';
    if (performance.now() < pulseUntil) return 'recognized';
    if (speechActive) return 'speech';
    if (listening) return 'listening';
    return 'starting';
  }

  function getLastHeard() { return lastHeard; }
  function getLastHeardAt() { return lastHeardAt; }
  function getError() { return lastError; }

  function suppress(ms) { mutedUntil = performance.now() + Math.max(0, ms || 0); }
  function isMuted() { return performance.now() < mutedUntil; }

  return {
    ANIMALS,
    CONTROL_WORD,
    isSupported,
    isSecure,
    describeError,
    start,
    stop,
    isActive,
    getLevel,
    getState,
    getLastHeard,
    getLastHeardAt,
    getError,
    suppress,
    isMuted,
    _parse: parse,
    _countCommands: countCommands,
    _normalize: normalizeText,
  };
})();
