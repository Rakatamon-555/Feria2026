/* PIXEL ARCADE — Fondo animado: estrellas, píxeles flotantes y estrellas fugaces */
(function () {
  'use strict';

  const canvas = document.getElementById('starfield');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let W = 0, H = 0, dpr = 1;
  let stars = [];
  let pixels = [];
  let meteor = null;
  let meteorTimer = 120;

  const STAR_COLORS = ['#ffffff', '#05f1ff', '#ff2bd6', '#ffe600', '#b537f5'];

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
  }

  function seed() {
    const count = Math.floor((W * H) / 9000);
    stars = Array.from({ length: Math.min(count, 260) }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      size: Math.random() < 0.78 ? 1 : (Math.random() < 0.5 ? 2 : 3),
      color: STAR_COLORS[(Math.random() * STAR_COLORS.length) | 0],
      phase: Math.random() * Math.PI * 2,
      speed: 0.6 + Math.random() * 1.6,
      drift: 0.02 + Math.random() * 0.05,
    }));
    pixels = Array.from({ length: 26 }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      size: 2 + ((Math.random() * 3) | 0) * 2,
      color: STAR_COLORS[(Math.random() * STAR_COLORS.length) | 0],
      vy: -(0.08 + Math.random() * 0.22),
      vx: (Math.random() - 0.5) * 0.15,
      alpha: 0.25 + Math.random() * 0.4,
    }));
  }

  function spawnMeteor() {
    const fromLeft = Math.random() < 0.5;
    meteor = {
      x: fromLeft ? -80 : W + 80,
      y: Math.random() * H * 0.35 + 20,
      vx: fromLeft ? 9 + Math.random() * 5 : -(9 + Math.random() * 5),
      vy: 4 + Math.random() * 2,
      life: 1,
    };
  }

  let t = 0;
  function frame() {
    t += 0.016;
    ctx.clearRect(0, 0, W, H);

    // Estrellas con parpadeo senoidal y deriva lenta
    for (const s of stars) {
      s.y += s.drift;
      if (s.y > H + 2) { s.y = -2; s.x = Math.random() * W; }
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.globalAlpha = tw;
      ctx.fillStyle = s.color;
      ctx.fillRect(s.x | 0, s.y | 0, s.size, s.size);
    }

    // Píxeles flotantes de colores neón (ascienden lentamente)
    for (const p of pixels) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.y < -6) { p.y = H + 6; p.x = Math.random() * W; }
      if (p.x < -6) p.x = W + 6; else if (p.x > W + 6) p.x = -6;
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x | 0, p.y | 0, p.size, p.size);
    }

    // Estrella fugaz ocasional
    if (!meteor && --meteorTimer <= 0) {
      spawnMeteor();
      meteorTimer = 240 + ((Math.random() * 420) | 0);
    }
    if (meteor) {
      meteor.x += meteor.vx;
      meteor.y += meteor.vy;
      meteor.life -= 0.022;
      if (meteor.life <= 0) {
        meteor = null;
      } else {
        const grad = ctx.createLinearGradient(meteor.x, meteor.y, meteor.x - meteor.vx * 9, meteor.y - meteor.vy * 9);
        grad.addColorStop(0, 'rgba(255,255,255,0.95)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = meteor.life;
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(meteor.x, meteor.y);
        ctx.lineTo(meteor.x - meteor.vx * 9, meteor.y - meteor.vy * 9);
        ctx.stroke();
      }
    }

    ctx.globalAlpha = 1;
    if (!reducedMotion) requestAnimationFrame(frame);
  }

  window.addEventListener('resize', resize, { passive: true });
  resize();
  frame();
})();
