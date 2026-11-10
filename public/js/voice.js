/* ══════════════════════════════════════════════════════════
   PIXEL ARCADE — Voice: reconocimiento de sonidos animales
   (Web Audio API + análisis espectral en tiempo real)

   No depende de palabras escritas: clasifica el timbre de la voz.
   Features por utterance: f0 (autocorrelación), centroide espectral,
   bandas log-mel de 16, ZCR, duración y nº de ráfagas.
   Cada animal tiene una firma; el ruido ambiente se rechaza por
   energía mínima, voicing mínimo y margen entre candidatos.
   ══════════════════════════════════════════════════════════ */
window.Voice = (function () {
  'use strict';

  const FFT = 2048;
  const BANDS = 16;
  const BAND_LO = 120;      // Hz
  const BAND_HI = 7000;     // Hz
  const ON_RATIO = 2.6;     // energía mínima sobre el piso de ruido
  const OFF_RATIO = 1.7;    // energía de corte
  const SILENCE_MS = 55;    // pausa que cierra una utterance
  const EARLY_MS = 80;      // mínimo de voz para intentar detección temprana
  const MAX_UTT_MS = 2000;
  const COOLDOWN_MS = 130;  // evita disparar dos veces por el mismo sonido
  const MIN_VOICED = 0.28;   // correlación máxima mínima (voz real)

  const ANIMALS = {
    chicken: { label: 'GALLINA', call: 'pio pio' },
    cow:     { label: 'VACA',    call: 'muuu' },
    sheep:   { label: 'OVEJA',   call: 'bee bee' },
    duck:    { label: 'PATO',    call: 'cuac cuac' },
  };

  // Firmas medidas sobre los audios de referencia (public/assets/sounds):
  //   vaca  1.84 s · f0 136 Hz · ZCR 0.045 · pico espectral 330-420 Hz
  //   oveja 1.02 s · f0 247 Hz · ZCR 0.104 · energía fuerte en 2.9-4.7 kHz
  //   pato  0.22 s · f0 134 Hz · ZCR 0.062 · pico espectral 1.2-1.9 kHz
  // El perfil se compara con desplazamiento por tono, así una imitación
  // humana (más aguda o más grave) sigue coincidiendo en timbre.
  const REFS = {
    cow: {
      f0: 136, dur: 1400, zcr: 0.045,
      bands: [0.006, 0.015, 0.015, 0.012, 0.214, 0.028, 0.033, 0.041,
              0.055, 0.106, 0.125, 0.084, 0.088, 0.081, 0.062, 0.034],
    },
    sheep: {
      f0: 247, dur: 850, zcr: 0.104,
      bands: [0.000, 0.001, 0.003, 0.003, 0.002, 0.025, 0.012, 0.050,
              0.133, 0.045, 0.042, 0.057, 0.194, 0.345, 0.073, 0.018],
    },
    duck: {
      f0: 134, dur: 220, zcr: 0.062,
      bands: [0.001, 0.002, 0.004, 0.006, 0.008, 0.033, 0.062, 0.090,
              0.089, 0.211, 0.258, 0.149, 0.056, 0.023, 0.006, 0.003],
    },
  };

  let ctx = null;
  let analyser = null;
  let stream = null;
  let source = null;
  let freqData = null;
  let timeData = null;
  let running = false;
  let rafId = 0;

  let noiseFloor = 0.0015;
  let level = 0;             // nivel suavizado 0..1 para el medidor
  let utterance = null;      // {frames:[], start, lastLoud, bandsSum, ...}
  let lastResultAt = 0;
  let callback = null;
  let mutedUntil = 0;        // silencio forzado mientras suena la referencia
  let targetKey = null;      // animal elegido: acelera la detección temprana
  let trained = loadTrained();

  // ── Utilidades ─────────────────────────────────────────────────
  function loadTrained() {
    try {
      const raw = localStorage.getItem('pixel-arcade-voice');
      return raw ? JSON.parse(raw) : {};
    } catch (_) { return {}; }
  }
  function saveTrained() {
    try { localStorage.setItem('pixel-arcade-voice', JSON.stringify(trained)); } catch (_) { /* modo privado */ }
  }

  function isSupported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
  }
  function isSecure() { return !!window.isSecureContext; }

  function describeError(err) {
    const name = (err && err.name) || '';
    if (!isSecure()) return 'El micrófono solo funciona en localhost o por HTTPS. Entrá por https://<IP>:3443 y aceptá el certificado.';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') return 'Permiso de micrófono denegado. Habilitalo en el candado de la barra de direcciones y reintentá.';
    if (name === 'NotFoundError') return 'No se detectó ningún micrófono.';
    if (name === 'NotReadableError') return 'El micrófono está siendo usado por otra aplicación. Cerrala y reintentá.';
    return 'No se pudo activar el micrófono. ' + ((err && err.message) || '');
  }

  // ── Arranque ───────────────────────────────────────────────────
  async function start(cb) {
    if (running) { callback = cb || callback; return true; }
    if (!isSupported()) {
      const err = new Error('mic-no-soportado');
      err.friendly = 'Este navegador no soporta acceso al micrófono.';
      throw err;
    }
    if (!isSecure()) {
      const err = new Error('contexto-inseguro');
      err.friendly = describeError(err);
      throw err;
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,   // queremos el sonido crudo
        noiseSuppression: false,   // el filtrado lo hacemos nosotros
        autoGainControl: false,    // el AGC borra las diferencias de timbre
      },
    });

    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    if (ctx.state === 'suspended') await ctx.resume();

    source = ctx.createMediaStreamSource(stream);
    analyser = ctx.createAnalyser();
    analyser.fftSize = FFT;
    analyser.smoothingTimeConstant = 0.2;
    source.connect(analyser);

    freqData = new Float32Array(analyser.frequencyBinCount);
    timeData = new Float32Array(analyser.fftSize);

    callback = cb || null;
    running = true;
    noiseFloor = 0.0015;
    utterance = null;
    lastResultAt = 0;
    loop();
    return true;
  }

  function stop() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    if (source) { try { source.disconnect(); } catch (_) { /* ya desconectado */ } }
    source = null;
    analyser = null;
    if (stream) for (const t of stream.getTracks()) t.stop();
    stream = null;
    if (ctx) { try { ctx.close(); } catch (_) { /* ya cerrado */ } }
    ctx = null;
    utterance = null;
    level = 0;
  }

  function isActive() { return running; }
  function getLevel() { return level; }

  // ── Análisis ───────────────────────────────────────────────────
  function hzToBin(hz) {
    const nyquist = ctx.sampleRate / 2;
    return Math.max(1, Math.round((hz / nyquist) * freqData.length));
  }

  function analyzeFrame() {
    analyser.getFloatFrequencyData(freqData);
    analyser.getFloatTimeDomainData(timeData);

    // Energía y ZCR en el dominio del tiempo
    let sum = 0, zc = 0, prev = 0;
    for (let i = 0; i < timeData.length; i++) {
      const v = timeData[i];
      sum += v * v;
      if (i > 0 && ((v >= 0) !== (prev >= 0))) zc++;
      prev = v;
    }
    const rms = Math.sqrt(sum / timeData.length);
    const zcr = zc / timeData.length;

    // Bandas log (16) + centroide + planitud
    const bands = new Array(BANDS).fill(0);
    const lo = hzToBin(BAND_LO);
    const hi = Math.min(freqData.length - 1, hzToBin(BAND_HI));
    const edges = [];
    for (let i = 0; i <= BANDS; i++) {
      edges.push(Math.round(lo * Math.pow(hi / lo, i / BANDS)));
    }
    let magSum = 0, weighted = 0, logSum = 0, binCount = 0;
    for (let b = 0; b < BANDS; b++) {
      let acc = 0;
      for (let i = edges[b]; i < Math.max(edges[b] + 1, edges[b + 1]); i++) {
        const m = Math.pow(10, freqData[i] / 20);
        acc += m;
        magSum += m;
        weighted += m * (i * (ctx.sampleRate / 2 / freqData.length));
        logSum += Math.log(m + 1e-9);
        binCount++;
      }
      bands[b] = acc;
    }
    const centroid = magSum > 0 ? weighted / magSum : 0;
    const flatness = binCount > 0
      ? Math.exp(logSum / binCount) / Math.max(1e-9, magSum / binCount)
      : 0;

    // f0 por autocorrelación normalizada
    const f0 = estimateF0();

    return { rms, zcr, bands, centroid, flatness, f0 };
  }

  function estimateF0() {
    const n = 1024;
    const sr = ctx.sampleRate;
    let best = 0, bestLag = 0;
    const minLag = Math.floor(sr / 800);
    const maxLag = Math.floor(sr / 70);
    let energy = 0;
    for (let i = 0; i < n; i++) energy += timeData[i] * timeData[i];
    if (energy < 1e-6) return { hz: 0, clarity: 0 };
    for (let lag = minLag; lag < maxLag; lag++) {
      let num = 0, den = 0;
      for (let i = 0; i < n - lag; i++) {
        num += timeData[i] * timeData[i + lag];
        den += timeData[i] * timeData[i];
      }
      const norm = den > 0 ? num / den : 0;
      if (norm > best) { best = norm; bestLag = lag; }
    }
    return { hz: bestLag ? sr / bestLag : 0, clarity: best };
  }

  // ── Segmentación en utterances ─────────────────────────────────
  function loop() {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    const f = analyzeFrame();
    const now = performance.now();

    // medidor de nivel (suavizado)
    const norm = Math.min(1, f.rms / 0.06);
    level += (norm - level) * (norm > level ? 0.5 : 0.12);

    // Reproduciendo el sonido de ejemplo: no escuchamos al micrófono,
    // pero tampoco ensuciamos el piso de ruido.
    if (now < mutedUntil) { utterance = null; return; }

    // piso de ruido adaptativo
    if (f.rms < noiseFloor) noiseFloor = noiseFloor * 0.97 + f.rms * 0.03;
    const onGate = Math.max(noiseFloor * ON_RATIO, 0.0022);
    const offGate = Math.max(noiseFloor * OFF_RATIO, 0.0015);

    if (f.rms > onGate) {
      if (!utterance) {
        utterance = {
          start: now, lastLoud: now, frames: 0, fired: false,
          f0s: [], centroids: [], zcrs: [], levels: [],
          bands: new Array(BANDS).fill(0),
          peaks: 0, lastPeakAt: 0, rising: false,
        };
      }
      const u = utterance;
      u.lastLoud = now;
      u.frames++;
      if (f.f0.clarity > 0.2 && f.f0.hz > 60) u.f0s.push(f.f0.hz);
      u.centroids.push(f.centroid);
      u.zcrs.push(f.zcr);
      u.levels.push(f.rms);
      for (let b = 0; b < BANDS; b++) u.bands[b] += f.bands[b];
      // ráfagas: picos de nivel separados
      const lvl = u.levels[u.levels.length - 1];
      const avg = u.levels.reduce((a, b) => a + b, 0) / u.levels.length;
      if (lvl > avg * 1.35 && now - u.lastPeakAt > 70) { u.peaks++; u.lastPeakAt = now; }
    } else if (utterance) {
      if (f.rms < offGate && now - utterance.lastLoud > SILENCE_MS) {
        finishUtterance(utterance, now);
        utterance = null;
      }
    }

    if (utterance && now - utterance.start > MAX_UTT_MS) {
      finishUtterance(utterance, now);
      utterance = null;
    }

    // Detección temprana: en cuanto el sonido es reconocible, se dispara.
    // Solo en partida (con animal objetivo): la pantalla de prueba usa la
    // clasificación completa, que es más precisa.
    if (utterance && targetKey && !utterance.fired && now - lastResultAt >= COOLDOWN_MS) {
      const elapsed = now - utterance.start;
      if (elapsed >= EARLY_MS && utterance.frames >= 5) {
        const prov = featuresFrom(utterance, elapsed);
        const res = classify(prov, true);
        if (res.animal) {
          utterance.fired = true;
          lastResultAt = now;
          if (callback) {
            callback({
              animal: res.animal,
              confidence: res.confidence,
              features: { f0: prov.f0, centroid: prov.centroid, zcr: prov.zcr, dur: prov.dur, bursts: prov.bursts },
            });
          }
        }
      }
    }
  }

  /** Extrae features de una utterance (completa o parcial). */
  function featuresFrom(u, dur) {
    const f0s = u.f0s.slice().sort((a, b) => a - b);
    const f0 = f0s.length ? f0s[Math.floor(f0s.length / 2)] : 0;
    const bands = u.bands.map((b) => b / Math.max(1, u.frames));
    return {
      f0,
      centroid: avg(u.centroids),
      zcr: avg(u.zcrs),
      dur,
      bursts: Math.max(1, u.peaks),
      bands,
      voicedness: u.frames ? f0s.length / u.frames : 0,
    };
  }

  function finishUtterance(u, now) {
    if (u.frames < 4) return;
    const dur = now - u.start;
    const f = featuresFrom(u, dur);

    // Muestreo para «ENTRENAR MI VOZ»: guardamos la firma de cada sonido
    // completo (aunque la detección temprana ya haya disparado).
    if (trainingKey && f.voicedness > 0.12) {
      trainingSamples.push(f);
      if (trainingSamples.length > 12) trainingSamples.shift();
    }

    // Si ya se disparó en caliente (detección temprana), no repetimos
    if (u.fired) { lastResultAt = now; return; }
    if (now - lastResultAt < COOLDOWN_MS) return;

    const res = classify(f, false);
    if (!res.animal) return;
    lastResultAt = now;
    if (callback) {
      callback({
        animal: res.animal,
        confidence: res.confidence,
        features: { f0: f.f0, centroid: f.centroid, zcr: f.zcr, dur: f.dur, bursts: f.bursts },
      });
    }
  }

  function avg(arr) {
    if (!arr.length) return 0;
    return arr.reduce((a, b) => a + b, 0) / arr.length;
  }

  // ── Clasificación ──────────────────────────────────────────────
  function band(v, lo, hi, soft) {
    if (v >= lo && v <= hi) return 1;
    const d = v < lo ? lo - v : v - hi;
    return Math.max(0, 1 - d / (soft || 1));
  }

  function normalizeProfile(bands) {
    let sum = 0;
    for (let b = 0; b < BANDS; b++) sum += bands[b] || 0;
    if (sum <= 0) return new Array(BANDS).fill(0);
    return bands.map((v) => (v || 0) / sum);
  }

  /** Brillo relativo: energía aguda (bandas 9-15) sobre grave (0-5). */
  function tiltOf(prof) {
    let low = 0, high = 0;
    for (let b = 0; b <= 5; b++) low += prof[b];
    for (let b = 9; b < BANDS; b++) high += prof[b];
    return high / Math.max(1e-6, low);
  }

  /** Distancia de forma espectral, normalizada por tono.
      Desplaza el perfil de referencia en bandas según la diferencia de f0:
      una imitación humana más aguda conserva los mismos formantes relativos.
      Se prueban también octavas por si la f0 se estimó mal. */
  function shapeDistance(refProf, prof, f0Ref, f0) {
    const bandOct = Math.log2(BAND_HI / BAND_LO) / BANDS;
    let best = Infinity;
    const candidates = f0 > 0 ? [f0, f0 / 2, f0 * 2] : [f0Ref];
    for (const cand of candidates) {
      const oct = Math.log2(Math.max(60, cand) / f0Ref);
      const shift = oct / bandOct;
      let d = 0;
      for (let b = 0; b < BANDS; b++) {
        const src = Math.max(0, Math.min(BANDS - 1, b + shift));
        const i0 = Math.floor(src);
        const i1 = Math.min(BANDS - 1, i0 + 1);
        const t = src - i0;
        const rv = refProf[i0] * (1 - t) + refProf[i1] * t;
        d += Math.abs(Math.log(1 + 40 * rv) - Math.log(1 + 40 * prof[b]));
      }
      best = Math.min(best, d / BANDS);
    }
    return best;
  }

  function shapeScore(refKey, prof, f0) {
    const ref = REFS[refKey];
    return Math.max(0, 1.2 - shapeDistance(ref.bands, prof, ref.f0, f0) * 2.0);
  }

  /** Puntaje de duración: 1 si es igual a la referencia, 0 si difiere
      por un factor de e^tol (tol ~1 ⇒ bastante tolerante). */
  function durScore(dur, refDur, tol) {
    const d = Math.abs(Math.log(Math.max(40, dur) / refDur));
    return Math.max(0, 1 - d / tol);
  }

  function classify(f, strict) {
    const prof = normalizeProfile(f.bands || []);
    const tilt = tiltOf(prof);
    const dur = f.dur || 0;
    const zcr = f.zcr || 0;
    // En detección temprana todavía no hay duración ni ritmo fiables:
    // puntuamos solo tono + timbre y exigimos más margen.
    const full = !strict;
    const s = {};

    // GALLINA — «pio pio»: chillido agudo, corto y repetido.
    s.chicken = 1.6 * band(f.f0, 430, 1500, 260)
      + 0.8 * band(f.centroid, 2200, 6000, 1000)
      + 0.4 * band(tilt, 2, 40, 8)
      + (full ? 0.8 * durScore(dur, 170, 0.9) + 0.6 * band(f.bursts, 1, 4, 1.5) : 0);

    // VACA — «muuu»: grave, largo, suave y continuo.
    s.cow = 1.4 * band(f.f0, 70, 300, 130)
      + 0.9 * band(zcr, 0, 0.085, 0.05)
      + 1.2 * shapeScore('cow', prof, f.f0)
      + (full ? 1.3 * durScore(dur, REFS.cow.dur, 1.1) + 0.5 * band(f.bursts, 1, 2, 1.2) : 0);

    // OVEJA — «bee bee»: áspero, sostenido medio, mucha energía aguda.
    s.sheep = 1.1 * band(f.f0, 140, 700, 220)
      + 1.2 * band(zcr, 0.075, 0.42, 0.045)
      + 1.2 * shapeScore('sheep', prof, f.f0)
      + (full ? 0.9 * durScore(dur, REFS.sheep.dur, 1.0) + 0.5 * band(f.bursts, 1, 7, 2) : 0);

    // PATO — «cuac cuac»: corto, nasal, con ráfagas repetidas.
    s.duck = 0.9 * band(f.f0, 90, 400, 120)
      + 0.5 * band(zcr, 0.03, 0.16, 0.06)
      + 1.5 * shapeScore('duck', prof, f.f0)
      + 0.7 * band(f.centroid, 1000, 2600, 700)
      + (full ? 1.3 * durScore(dur, REFS.duck.dur, 0.9) + 1.0 * band(f.bursts, 2, 5, 1.4) : 0);

    // Plantilla entrenada por el jugador (gana peso si es parecida)
    for (const key of Object.keys(trained)) {
      if (!ANIMALS[key]) continue;   // ignora animales retirados (cerdo, conejo)
      const t = trained[key];
      const dist = templateDistance(t, f);
      s[key] = (s[key] || 0) + Math.max(0, 2.6 - dist * 3.2);
    }

    // Ruido: un sonido muy poco "vocal" y sin aspereza no es un animal.
    const voiceLike = f.voicedness >= MIN_VOICED || zcr > 0.075;
    if (!voiceLike && !Object.keys(trained).length) return { animal: null, confidence: 0 };

    // En partida solo importa el animal elegido. La detección temprana
    // (sin duración todavía) acepta el objetivo si va a la cabeza.
    if (strict && targetKey) {
      const tScore = s[targetKey] || 0;
      let otherBest = 0;
      for (const key of Object.keys(s)) {
        if (key !== targetKey && s[key] > otherBest) otherBest = s[key];
      }
      if (tScore >= 2.4 && tScore >= otherBest * 0.9) {
        return { animal: targetKey, confidence: Math.min(1, tScore / 4.4) };
      }
      return { animal: null, confidence: 0 };
    }

    let best = null, bestScore = 0, second = 0;
    for (const key of Object.keys(s)) {
      if (s[key] > bestScore) { second = bestScore; bestScore = s[key]; best = key; }
      else if (s[key] > second) second = s[key];
    }
    // Margen: el ganador debe destacar claramente.
    const minScore = strict ? 2.1 : 2.6;
    const minMargin = strict ? 0.7 : 0.45;
    if (bestScore < minScore || bestScore - second < minMargin) return { animal: null, confidence: 0 };
    return { animal: best, confidence: Math.min(1, bestScore / 4.4) };
  }

  function templateDistance(t, f) {
    // distancia normalizada entre perfil de bandas + f0 + centroide
    let d = 0;
    for (let b = 0; b < BANDS; b++) {
      const a = Math.log(1 + (t.bands[b] || 0));
      const c = Math.log(1 + (f.bands[b] || 0));
      d += Math.abs(a - c);
    }
    d /= BANDS;
    const f0d = Math.abs(Math.log((t.f0 || 100) / 100) - Math.log((f.f0 || 100) / 100));
    const cd = Math.abs(Math.log((t.centroid + 200) / (f.centroid + 200)));
    return d * 1.6 + f0d * 0.5 + cd * 0.4;
  }

  // ── Entrenamiento con la voz real del jugador ───────────────────
  let trainingKey = null;
  let trainingSamples = [];

  function trainStart(animalKey) {
    trainingKey = animalKey;
    trainingSamples = [];
  }
  function trainStop() {
    const key = trainingKey;
    trainingKey = null;
    if (!key || !trainingSamples.length) return null;
    const avgBands = new Array(BANDS).fill(0);
    let f0 = 0, centroid = 0;
    for (const s of trainingSamples) {
      for (let b = 0; b < BANDS; b++) avgBands[b] += s.bands[b] / s.bands.length;
      f0 += s.f0; centroid += s.centroid;
    }
    const tpl = {
      bands: avgBands.map((b) => b / trainingSamples.length),
      f0: f0 / trainingSamples.length,
      centroid: centroid / trainingSamples.length,
    };
    trained[key] = tpl;
    saveTrained();
    return tpl;
  }
  function hasTraining(animalKey) { return !!trained[animalKey]; }
  function clearTraining(animalKey) { delete trained[animalKey]; saveTrained(); }

  /** Ignora la entrada durante `ms` (se usa al reproducir el sonido de ejemplo,
      para que el micrófono no confunda el parlante con el jugador). */
  function suppress(ms) { mutedUntil = performance.now() + Math.max(0, ms || 0); }
  function isMuted() { return performance.now() < mutedUntil; }

  /** Animal elegido por el jugador (null = detectar cualquiera). */
  function setTarget(key) { targetKey = key && ANIMALS[key] ? key : null; }
  function getTarget() { return targetKey; }

  return {
    ANIMALS,
    isSupported,
    isSecure,
    describeError,
    start,
    stop,
    isActive,
    getLevel,
    suppress,
    isMuted,
    setTarget,
    getTarget,
    _classify: classify,   // hook interno para verificar la afinación
    trainStart,
    trainStop,
    getTrainingCount: () => trainingSamples.length,
    hasTraining,
    clearTraining,
  };
})();
