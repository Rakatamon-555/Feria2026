/* ══════════════════════════════════════════════════════════
   PIXEL ARCADE — Cámara (getUserMedia + MediaPipe Tasks Vision)
   - Solicita permiso ANTES de activar la cámara
   - Vista previa pequeña con landmarks para verificar el tracking
   - Nunca graba ni almacena imágenes o video: solo procesa frames
   - La cámara se apaga por completo al salir del juego o en game over
   ══════════════════════════════════════════════════════════ */
window.CameraSys = (function () {
  'use strict';

  const VISION_BASE = '/vendor/tasks-vision';
  const HAND_MODEL = '/models/hand_landmarker.task';
  const FACE_MODEL = '/models/face_landmarker.task';

  let stream = null;
  let video = null;
  let previewEl = null;
  let previewCanvas = null;
  let previewCtx = null;
  let previewStage = null;

  let handLandmarker = null;
  let faceLandmarker = null;
  let visionResolver = null;

  let lastVideoTime = -1;
  let lastHandResult = null;
  let lastFaceResult = null;

  // ── Soporte y contexto seguro ───────────────────────────────────
  function isSecure() { return !!window.isSecureContext; }
  function hasGetUserMedia() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  function isSupported() { return isSecure() && hasGetUserMedia(); }

  /** Mensaje de error amigable según la causa del fallo. */
  function describeError(err) {
    const name = (err && err.name) || '';
    if (!isSecure()) {
      return 'La cámara solo funciona en localhost o por HTTPS. Si entrás desde otro dispositivo de la red, usá https://<IP-DE-ESTA-PC>:3443 (con "Avanzado → Continuar") o pedile al profe que configure Chrome con el flag insecure-origin.';
    }
    if (!hasGetUserMedia()) return 'Este navegador no soporta acceso a la cámara.';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Permiso de cámara denegado. Habilitá la cámara en el candado de la barra de direcciones y tocá ACTIVAR CÁMARA de nuevo.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'No se detectó ninguna cámara conectada.';
    if (name === 'NotReadableError' || name === 'TrackStartError') return 'La cámara está siendo usada por otra aplicación. Cerrala y reintentá.';
    if (name === 'OverconstrainedError') return 'La cámara no cumple los requisitos mínimos (probá con otra cámara).';
    return 'No se pudo activar la cámara. ' + ((err && err.message) || 'Error desconocido.');
  }

  // ── Carga perezosa de modelos MediaPipe ─────────────────────────
  async function resolver() {
    if (visionResolver) return visionResolver;
    const mod = await import(VISION_BASE + '/vision_bundle.mjs');
    visionResolver = await mod.FilesetResolver.forVisionTasks(VISION_BASE + '/wasm');
    visionResolver._mod = mod;
    return visionResolver;
  }

  async function loadHand() {
    if (handLandmarker) return handLandmarker;
    const r = await resolver();
    const mod = r._mod;
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: HAND_MODEL, delegate },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.5,
    });
    try {
      handLandmarker = await mod.HandLandmarker.createFromOptions(r, opts('GPU'));
    } catch (_) {
      handLandmarker = await mod.HandLandmarker.createFromOptions(r, opts('CPU'));
    }
    return handLandmarker;
  }

  async function loadFace() {
    if (faceLandmarker) return faceLandmarker;
    const r = await resolver();
    const mod = r._mod;
    const opts = (delegate) => ({
      baseOptions: { modelAssetPath: FACE_MODEL, delegate },
      runningMode: 'VIDEO',
      numFaces: 1,
      minFaceDetectionConfidence: 0.55,
      minFacePresenceConfidence: 0.55,
      minTrackingConfidence: 0.5,
      outputFaceBlendshapes: false,
    });
    try {
      faceLandmarker = await mod.FaceLandmarker.createFromOptions(r, opts('GPU'));
    } catch (_) {
      faceLandmarker = await mod.FaceLandmarker.createFromOptions(r, opts('CPU'));
    }
    return faceLandmarker;
  }

  // ── Ciclo de vida ───────────────────────────────────────────────
  /**
   * Pide permiso y arranca la cámara + el modelo indicado.
   * @param {'hand'|'face'} kind
   */
  async function start(kind) {
    if (stream) return api; // ya activa

    if (!isSupported()) {
      const err = new Error('camara-no-soportada');
      err.friendly = describeError(err);
      throw err;
    }

    let granted;
    try {
      granted = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false, // la voz no se usa ni se graba
      });
    } catch (err) {
      err.friendly = describeError(err);
      throw err;
    }
    stream = granted;

    video = document.createElement('video');
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    await video.play();

    // Esperar dimensiones reales del stream
    await new Promise((resolve) => {
      if (video.videoWidth > 0) return resolve();
      video.addEventListener('loadedmetadata', resolve, { once: true });
      setTimeout(resolve, 2500);
    });

    if (kind === 'hand') await loadHand();
    else await loadFace();

    lastVideoTime = -1;
    lastHandResult = null;
    lastFaceResult = null;
    return api;
  }

  /** Inserta la vista previa (video espejado + canvas de landmarks) en el stage. */
  function mountPreview(stageEl) {
    if (!stageEl || !video) return null;
    if (previewEl) unmountPreview();

    previewStage = stageEl;
    previewEl = document.createElement('div');
    previewEl.className = 'cam-preview';
    previewEl.setAttribute('aria-hidden', 'true');
    previewEl.innerHTML =
      '<span class="cam-preview-label">VISTA PREVIA</span>' +
      '<span class="cam-preview-dot"></span>';

    video.classList.add('cam-video');
    previewEl.appendChild(video);

    previewCanvas = document.createElement('canvas');
    previewCanvas.className = 'cam-canvas';
    previewEl.appendChild(previewCanvas);
    previewCtx = previewCanvas.getContext('2d');

    stageEl.appendChild(previewEl);
    sizePreviewCanvas();
    return previewEl;
  }

  function sizePreviewCanvas() {
    if (!previewCanvas) return;
    const w = video && video.videoWidth ? video.videoWidth : 320;
    const h = video && video.videoHeight ? video.videoHeight : 240;
    previewCanvas.width = w;
    previewCanvas.height = h;
  }

  function unmountPreview() {
    if (previewEl && previewEl.parentNode) previewEl.parentNode.removeChild(previewEl);
    // El video vuelve a quedar "detached"; se libera en stop()
    previewEl = null;
    previewCanvas = null;
    previewCtx = null;
    previewStage = null;
  }

  function stop() {
    unmountPreview();
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
    }
    stream = null;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    video = null;
    lastVideoTime = -1;
    lastHandResult = null;
    lastFaceResult = null;
  }

  function isActive() { return !!stream; }
  function getVideo() { return video; }

  // ── Detección (cache por frame de video) ────────────────────────
  function frameStamp() {
    return video ? video.currentTime : -1;
  }

  function detectHand() {
    if (!handLandmarker || !video) return null;
    const t = frameStamp();
    if (t === lastVideoTime) return lastHandResult;
    lastVideoTime = t;
    try {
      const result = handLandmarker.detectForVideo(video, performance.now());
      lastHandResult = result && result.landmarks && result.landmarks.length ? result.landmarks[0] : null;
    } catch (_) {
      lastHandResult = null;
    }
    return lastHandResult;
  }

  function detectFace() {
    if (!faceLandmarker || !video) return null;
    const t = frameStamp();
    if (t === lastVideoTime) return lastFaceResult;
    lastVideoTime = t;
    try {
      const result = faceLandmarker.detectForVideo(video, performance.now());
      lastFaceResult = result && result.faceLandmarks && result.faceLandmarks.length ? result.faceLandmarks[0] : null;
    } catch (_) {
      lastFaceResult = null;
    }
    return lastFaceResult;
  }

  // ── Vista previa con landmarks ──────────────────────────────────
  function clearPreview() {
    if (previewCtx) previewCtx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
  }

  function dot(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawHandPreview() {
    if (!previewCtx) return;
    clearPreview();
    const lm = lastHandResult;
    if (!lm) return;
    const w = previewCanvas.width, h = previewCanvas.height;
    // Espejo horizontal igual que el video
    const px = (p) => (1 - p.x) * w;
    const py = (p) => p.y * h;
    for (let i = 0; i < lm.length; i++) {
      dot(previewCtx, px(lm[i]), py(lm[i]), i === 8 ? 4 : 2, i === 8 ? '#39ff14' : '#05f1ff');
    }
  }

  function drawFacePreview() {
    if (!previewCtx) return;
    clearPreview();
    const lm = lastFaceResult;
    if (!lm) return;
    const w = previewCanvas.width, h = previewCanvas.height;
    const px = (p) => (1 - p.x) * w;
    const py = (p) => p.y * h;
    const nose = lm[1];
    // Ojos (esquinas) y nariz
    for (const i of [33, 133, 362, 263]) dot(previewCtx, px(lm[i]), py(lm[i]), 2.5, '#ffe600');
    dot(previewCtx, px(lm[159]), py(lm[159]), 2, '#ffe600');
    dot(previewCtx, px(lm[145]), py(lm[145]), 2, '#ffe600');
    dot(previewCtx, px(lm[386]), py(lm[386]), 2, '#ffe600');
    dot(previewCtx, px(lm[374]), py(lm[374]), 2, '#ffe600');
    dot(previewCtx, px(nose), py(nose), 4.5, '#ff2bd6');
    // Línea guía nariz → centro
    previewCtx.strokeStyle = 'rgba(255, 43, 214, 0.5)';
    previewCtx.lineWidth = 1.5;
    previewCtx.beginPath();
    previewCtx.moveTo(px(nose), py(nose));
    previewCtx.lineTo(w / 2, py(nose));
    previewCtx.stroke();
  }

  const api = {
    isSupported,
    isSecure,
    describeError,
    start,
    mountPreview,
    unmountPreview,
    stop,
    isActive,
    getVideo,
    detectHand,
    detectFace,
    drawHandPreview,
    drawFacePreview,
  };
  return api;
})();
