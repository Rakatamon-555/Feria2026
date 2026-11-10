/* PIXEL ARCADE — Ranking y Salón de la Fama (render + interacción) */
window.Ranking = (function () {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const GAMES = ['general', 'fruit-slash', 'space-nose', 'animal-crossing'];
  const ANIMAL_LABEL = {
    chicken: 'GALLINA', cow: 'VACA', pig: 'CERDO',
    sheep: 'OVEJA', duck: 'PATO', rabbit: 'CONEJO',
  };
  let currentTab = 'general';
  let currentPlayerId = null;

  const podiumEl = () => $('#ranking-podium');
  const listEl = () => $('#ranking-list');
  const emptyEl = () => $('#ranking-empty');

  const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const fmt = (n) => Number(n || 0).toLocaleString('es-AR');

  function setCurrentPlayer(id) { currentPlayerId = id; }

  function medalLabel(pos) { return ['1°', '2°', '3°'][pos] || `${pos + 1}°`; }

  function renderGeneral(rows) {
    const top3 = rows.slice(0, 3);
    const rest = rows.slice(3, 10);

    podiumEl().innerHTML = [1, 0, 2].map((i) => {
      const r = top3[i];
      const place = i + 1;
      if (!r) return `<div class="podium-slot podium-${place}"><div class="podium-rank">${medalLabel(i)}</div><div class="podium-name">???</div><div class="podium-bar"></div></div>`;
      return `
        <div class="podium-slot podium-${place}">
          <div class="podium-rank">${medalLabel(i)}</div>
          <div class="podium-name" title="${escapeHtml(r.nombre)}">${escapeHtml(r.nombre)}</div>
          ${r.curso ? `<div class="podium-course">${escapeHtml(r.curso)}</div>` : ''}
          <div class="podium-score">${fmt(r.total)} PTS</div>
          <div class="podium-bar">${place === 1 ? '<span class="podium-crown">CAMPEÓN</span>' : ''}</div>
        </div>`;
    }).join('');

    listEl().innerHTML = rest.map((r, idx) => `
      <li class="ranking-row${r.id === currentPlayerId ? ' is-me' : ''}">
        <span class="ranking-pos">${medalLabel(idx + 3)}</span>
        <span class="ranking-name">${escapeHtml(r.nombre)}<small>${escapeHtml(r.curso)}</small></span>
        <span class="ranking-detail">FRUIT ${fmt(r.fruit)} + SPACE ${fmt(r.space)} + CRUZA ${fmt(r.crossing)}</span>
        <span class="ranking-score">${fmt(r.total)} PTS</span>
      </li>`).join('');
  }

  function renderGame(rows, game) {
    const top3 = rows.slice(0, 3);
    const rest = rows.slice(3, 10);

    podiumEl().innerHTML = [1, 0, 2].map((i) => {
      const r = top3[i];
      const place = i + 1;
      if (!r) return `<div class="podium-slot podium-${place}"><div class="podium-rank">${medalLabel(i)}</div><div class="podium-name">???</div><div class="podium-bar"></div></div>`;
      return `
        <div class="podium-slot podium-${place}">
          <div class="podium-rank">${medalLabel(i)}</div>
          <div class="podium-name" title="${escapeHtml(r.nombre)}">${escapeHtml(r.nombre)}</div>
          ${r.curso ? `<div class="podium-course">${escapeHtml(r.curso)}</div>` : ''}
          <div class="podium-score">${fmt(r.score)} PTS</div>
          <div class="podium-bar">${place === 1 ? '<span class="podium-crown">REY</span>' : ''}</div>
        </div>`;
    }).join('');

    listEl().innerHTML = rest.map((r, idx) => `
      <li class="ranking-row${r.id === currentPlayerId ? ' is-me' : ''}">
        <span class="ranking-pos">${medalLabel(idx + 3)}</span>
        <span class="ranking-name">${escapeHtml(r.nombre)}${r.curso ? `<small>${escapeHtml(r.curso)}</small>` : ''}</span>
        <span class="ranking-detail">${r.animal ? (ANIMAL_LABEL[r.animal] || r.animal) + ' · ' : ''}NIVEL ${r.level} · ${r.partidas} ${r.partidas === 1 ? 'PARTIDA' : 'PARTIDAS'}</span>
        <span class="ranking-score">${fmt(r.score)} PTS</span>
      </li>`).join('');
  }

  async function refresh() {
    const tabs = $$('.ranking-tab');
    tabs.forEach((t) => {
      const active = t.dataset.tab === currentTab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });

    try {
      const data = await Api.getRanking(currentTab);
      const rows = data.rows || [];
      emptyEl().hidden = rows.length !== 0;
      if (rows.length === 0) {
        podiumEl().innerHTML = '';
        listEl().innerHTML = '';
        return;
      }
      if (currentTab === 'general') renderGeneral(rows);
      else renderGame(rows, currentTab);
    } catch (err) {
      emptyEl().hidden = false;
      emptyEl().innerHTML = 'NO SE PUDO CARGAR EL RANKING<br><span class="blink">REVISÁ LA CONEXIÓN</span>';
      podiumEl().innerHTML = '';
      listEl().innerHTML = '';
      console.error(err);
    }
  }

  function setTab(tab) {
    if (!GAMES.includes(tab)) return;
    currentTab = tab;
    refresh();
  }

  async function refreshRecords() {
    try {
      const { records, stats } = await Api.getRecords();
      const set = (id, value) => { const el = $(id); if (el) el.textContent = value; };

      set('#rec-fruit-name', records.fruitSlash?.nombre || '—');
      set('#rec-fruit-course', records.fruitSlash?.curso || 'Aún sin jugadas');
      set('#rec-fruit-score', fmt(records.fruitSlash?.score || 0));

      set('#rec-space-name', records.spaceNose?.nombre || '—');
      set('#rec-space-course', records.spaceNose?.curso || 'Aún sin jugadas');
      set('#rec-space-score', fmt(records.spaceNose?.score || 0));

      set('#rec-ac-name', records.animalCrossing?.nombre || '—');
      set('#rec-ac-course', records.animalCrossing?.curso || 'Aún sin jugadas');
      set('#rec-ac-score', fmt(records.animalCrossing?.score || 0));

      set('#rec-general-name', records.general?.nombre || '—');
      set('#rec-general-course', records.general?.curso || 'Aún sin jugadas');
      set('#rec-general-total', fmt(records.general?.total || 0));

      set('#rec-active-name', records.mostActive?.nombre || '—');
      set('#rec-active-course', records.mostActive?.curso || 'Aún sin jugadas');
      set('#rec-active-count', fmt(records.mostActive?.partidas || 0));

      set('#stat-players', fmt(stats.players));
      set('#stat-games', fmt(stats.games));
      set('#stat-points', fmt(stats.totalPoints));

      set('#card-best-fruit', records.fruitSlash ? `${fmt(records.fruitSlash.score)} PTS · ${records.fruitSlash.nombre}` : 'SIN MARCA');
      set('#card-best-space', records.spaceNose ? `${fmt(records.spaceNose.score)} PTS · ${records.spaceNose.nombre}` : 'SIN MARCA');
      set('#card-best-ac', records.animalCrossing ? `${fmt(records.animalCrossing.score)} PTS · ${records.animalCrossing.nombre}` : 'SIN MARCA');
    } catch (err) {
      console.error('No se pudieron cargar los récords:', err);
    }
  }

  function init() {
    $$('.ranking-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        if (window.AudioSys) AudioSys.sfx.button();
        setTab(tab.dataset.tab);
      });
    });
    $('#btn-refresh-ranking')?.addEventListener('click', () => {
      if (window.AudioSys) AudioSys.sfx.button();
      refresh();
      refreshRecords();
    });
  }

  return { init, refresh, refreshRecords, setCurrentPlayer };
})();
