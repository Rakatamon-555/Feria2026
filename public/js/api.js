/* PIXEL ARCADE — Cliente de la API del servidor */
window.Api = (function () {
  'use strict';

  const TIMEOUT_MS = 10000;

  async function request(path, options = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetch(path, {
        ...options,
        signal: controller.signal,
        headers: options.body ? { 'Content-Type': 'application/json', ...(options.headers || {}) } : options.headers,
      });
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('El servidor tardó demasiado. Revisá la conexión.');
      throw new Error('No se pudo conectar con el servidor. ¿Está encendido?');
    } finally {
      clearTimeout(timer);
    }

    let data = null;
    try { data = await res.json(); } catch (_) { /* respuesta no JSON */ }

    if (!res.ok || !data || data.ok === false) {
      throw new Error((data && data.error) || `Error del servidor (${res.status}).`);
    }
    return data;
  }

  return {
    registerPlayer(nombre) {
      return request('/api/players', { method: 'POST', body: JSON.stringify({ nombre }) });
    },
    submitScore({ playerId, game, score, level, animal }) {
      return request('/api/scores', {
        method: 'POST',
        body: JSON.stringify({
          playerId, game, score: Math.floor(score), level: Math.floor(level),
          animal: animal || '',
        }),
      });
    },
    getRanking(game = 'general') {
      return request(`/api/ranking?game=${encodeURIComponent(game)}`);
    },
    getRecords() {
      return request('/api/records');
    },
  };
})();
