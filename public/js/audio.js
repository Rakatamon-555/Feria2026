/* PIXEL ARCADE — Audio 8 bits: música chiptune de fondo + efectos con Web Audio API */
window.AudioSys = (function () {
  'use strict';

  const STORAGE_KEY = 'pixel-arcade-sound';
  const BPM = 132;
  const STEPS_PER_BAR = 8;
  const TOTAL_STEPS = 32; // 4 compases de 8 tiempos
  const STEP_DUR = 60 / BPM / 2; // corcheas

  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let sfxGain = null;
  let noiseBuffer = null;

  let enabled = true;
  try { enabled = localStorage.getItem(STORAGE_KEY) !== 'off'; } catch (_) { /* privado */ }

  let musicTimer = null;
  let nextStepTime = 0;
  let currentStep = 0;
  let musicPlaying = false;

  // ── Patrones musicales (números MIDI, 0 = silencio) ─────────────
  const LEAD = [
    69, 0, 72, 76, 0, 72, 0, 0,   // Am — A C E
    65, 0, 69, 72, 0, 69, 0, 0,   // F  — F A C
    72, 0, 76, 79, 0, 76, 0, 0,   // C  — C E G
    74, 71, 67, 0, 74, 0, 67, 0,  // G  — frase de tensión
  ];
  // Bajo: raíz de cada acorde con un "martillazo" y quinta al final del compás
  const ROOTS = [45, 41, 48, 43]; // A2 F2 C3 G2
  const BASS_USE = [];
  for (let step = 0; step < TOTAL_STEPS; step++) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    BASS_USE.push(s === 0 || s === 3 || s === 4 ? ROOTS[bar] : (s === 6 ? ROOTS[bar] + 7 : 0));
  }
  const KICK  = [0, 4, 8, 12, 16, 20, 24, 28];
  const HAT   = [2, 6, 10, 14, 18, 22, 26, 30];

  const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function ensureCtx() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    masterGain = ctx.createGain();
    masterGain.gain.value = 0.55;
    masterGain.connect(ctx.destination);

    musicGain = ctx.createGain();
    musicGain.gain.value = 0.32;
    musicGain.connect(masterGain);

    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.6;
    sfxGain.connect(masterGain);

    // Buffer de ruido reutilizable (percusión / explosiones)
    const len = ctx.sampleRate * 1.2;
    noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    return ctx;
  }

  function resume() {
    if (ctx && ctx.state === 'suspended') ctx.resume();
  }

  // ── Primitivas ──────────────────────────────────────────────────
  function tone({ freq, type = 'square', dur = 0.12, when = 0, vol = 0.5, dest, slideTo }) {
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(dest || sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise({ dur = 0.3, when = 0, vol = 0.6, type = 'lowpass', freq = 800, q = 1, dest }) {
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(freq, t0);
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(gain).connect(dest || sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // ── Secuenciador de música ──────────────────────────────────────
  function scheduleStep(step, time) {
    const when = time - ctx.currentTime;

    // Bajo (triángulo, presente en corcheas del patrón)
    const bassNote = BASS_USE[step];
    if (bassNote) {
      tone({ freq: midiToFreq(bassNote), type: 'triangle', dur: STEP_DUR * 0.9, when, vol: 0.55, dest: musicGain });
    }
    // Melodía (cuadro)
    const leadNote = LEAD[step];
    if (leadNote) {
      tone({ freq: midiToFreq(leadNote), type: 'square', dur: STEP_DUR * 0.82, when, vol: 0.16, dest: musicGain });
      // Octava inferior muy suave para engordar el chip
      tone({ freq: midiToFreq(leadNote - 12), type: 'square', dur: STEP_DUR * 0.82, when, vol: 0.07, dest: musicGain });
    }
    // Bombo
    if (KICK.includes(step)) {
      tone({ freq: 120, slideTo: 42, type: 'sine', dur: 0.16, when, vol: 0.8, dest: musicGain });
    }
    // Hi-hat
    if (HAT.includes(step)) {
      noise({ dur: 0.04, when, vol: 0.22, type: 'highpass', freq: 6500, dest: musicGain });
    }
  }

  function tickMusic() {
    if (!ctx) return;
    const ahead = ctx.currentTime + 0.18;
    while (nextStepTime < ahead) {
      scheduleStep(currentStep, nextStepTime);
      nextStepTime += STEP_DUR;
      currentStep = (currentStep + 1) % TOTAL_STEPS;
    }
  }

  function startMusic() {
    if (!ensureCtx() || musicPlaying) return;
    resume();
    musicPlaying = true;
    currentStep = 0;
    nextStepTime = ctx.currentTime + 0.06;
    musicTimer = setInterval(tickMusic, 30);
  }

  function stopMusic() {
    musicPlaying = false;
    if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  }

  // ── Efectos de sonido ───────────────────────────────────────────
  const sfx = {
    button() { ensureCtx(); if (!enabled) return; resume(); tone({ freq: 880, slideTo: 660, type: 'square', dur: 0.07, vol: 0.35 }); },
    coin() { ensureCtx(); if (!enabled) return; resume(); tone({ freq: 988, type: 'square', dur: 0.08, vol: 0.3 }); tone({ freq: 1319, type: 'square', dur: 0.28, when: 0.08, vol: 0.3 }); },
    slice() {
      ensureCtx(); if (!enabled) return; resume();
      noise({ dur: 0.1, vol: 0.32, type: 'bandpass', freq: 2400, q: 2.5 });
      tone({ freq: 1500, slideTo: 480, type: 'sawtooth', dur: 0.12, vol: 0.22 });
    },
    combo() { ensureCtx(); if (!enabled) return; resume(); tone({ freq: 1568, type: 'square', dur: 0.09, vol: 0.3 }); tone({ freq: 2093, type: 'square', dur: 0.18, when: 0.09, vol: 0.3 }); },
    bomb() {
      ensureCtx(); if (!enabled) return; resume();
      noise({ dur: 0.7, vol: 0.75, type: 'lowpass', freq: 420 });
      tone({ freq: 110, slideTo: 38, type: 'sine', dur: 0.6, vol: 0.75 });
    },
    lifeLost() {
      ensureCtx(); if (!enabled) return; resume();
      [64, 60, 57].forEach((m, i) => tone({ freq: midiToFreq(m), type: 'square', dur: 0.16, when: i * 0.15, vol: 0.3 }));
    },
    levelUp() {
      ensureCtx(); if (!enabled) return; resume();
      [72, 76, 79, 84].forEach((m, i) => tone({ freq: midiToFreq(m), type: 'square', dur: 0.12, when: i * 0.09, vol: 0.3 }));
    },
    gameOver() {
      ensureCtx(); if (!enabled) return; resume();
      [69, 65, 62, 57].forEach((m, i) => tone({ freq: midiToFreq(m), type: 'triangle', dur: 0.3, when: i * 0.22, vol: 0.45 }));
    },
    shoot() { ensureCtx(); if (!enabled) return; resume(); tone({ freq: 1250, slideTo: 880, type: 'square', dur: 0.06, vol: 0.16 }); },
    missile() {
      ensureCtx(); if (!enabled) return; resume();
      tone({ freq: 640, slideTo: 150, type: 'square', dur: 0.18, vol: 0.3 });
      noise({ dur: 0.08, vol: 0.18, type: 'bandpass', freq: 1500, q: 1.2 });
    },
    hit() {
      ensureCtx(); if (!enabled) return; resume();
      noise({ dur: 0.14, vol: 0.35, type: 'bandpass', freq: 900, q: 1.6 });
      tone({ freq: 320, slideTo: 75, type: 'square', dur: 0.16, vol: 0.28 });
    },
    ufo() { ensureCtx(); if (!enabled) return; resume(); [88, 93, 88, 93].forEach((m, i) => tone({ freq: midiToFreq(m), type: 'square', dur: 0.07, when: i * 0.07, vol: 0.18 })); },
    bunkerHit() { ensureCtx(); if (!enabled) return; resume(); noise({ dur: 0.05, vol: 0.2, type: 'lowpass', freq: 1800 }); },
    march(step) {
      // Compás de invasión: 4 notas graves que suenan como un bajo chiptune
      ensureCtx(); if (!enabled) return; resume();
      const seq = [55, 55, 65.41, 49];
      tone({ freq: seq[step % 4], type: 'triangle', dur: 0.14, vol: 0.5 });
    },
  };

  // ── API pública ─────────────────────────────────────────────────
  return {
    /** Llamar en el primer gesto del usuario (click/tap/tecla). */
    unlock() {
      if (!ensureCtx()) return;
      resume();
      if (enabled) startMusic();
    },
    /** Alterna música + SFX. Devuelve el nuevo estado (true = encendido). */
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off'); } catch (_) { /* privado */ }
      if (enabled) { ensureCtx(); resume(); startMusic(); } else { stopMusic(); }
      return enabled;
    },
    isEnabled() { return enabled; },
    setMusicDucked(ducked) {
      if (musicGain && ctx) musicGain.gain.setTargetAtTime(ducked ? 0.12 : 0.32, ctx.currentTime, 0.1);
    },
    sfx,
  };
})();
