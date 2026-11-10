/**
 * PIXEL ARCADE — Servidor
 * Express + SQLite (node:sqlite integrado, sin dependencias nativas)
 *
 * Endpoints:
 *   POST /api/players          Registrar / recuperar jugador (nombre + curso)
 *   POST /api/scores           Guardar partida
 *   GET  /api/ranking?game=... Ranking top 10 (general | fruit-slash | space-nose)
 *   GET  /api/records          Récords y estadísticas globales
 *   GET  /api/export.csv       Exportar todas las partidas (para docentes)
 *   GET  /api/health           Health check
 *
 * HTTPS opcional (la cámara del navegador lo exige fuera de localhost):
 *   node server.js --https     → HTTP en :3000 + HTTPS autofirmado en :3443
 */
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const http = require('node:http');
const https = require('node:https');
const express = require('express');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT || 3000);
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);
const USE_HTTPS = process.argv.includes('--https') || process.env.ENABLE_HTTPS === '1';

const ROOT = __dirname;
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'pixel-arcade.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------------------------------------------------------------- SQLite ---
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    nombre     TEXT NOT NULL,
    curso      TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE UNIQUE INDEX IF NOT EXISTS idx_players_unique
    ON players (lower(nombre), lower(curso));

  CREATE TABLE IF NOT EXISTS scores (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    game       TEXT NOT NULL CHECK (game IN ('fruit-slash','space-nose','animal-crossing')),
    score      INTEGER NOT NULL CHECK (score >= 0 AND score <= 10000000),
    level      INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 999),
    animal     TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS idx_scores_game   ON scores(game);
  CREATE INDEX IF NOT EXISTS idx_scores_player ON scores(player_id);
`);

// Migración automática: bases viejas (sin 'animal-crossing', con 'space-pixel'
// o sin la columna 'animal'). Se reconstruye la tabla conservando los datos.
const scoresSql = (db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='scores'").get() || {}).sql || '';
const oldCols = db.prepare('PRAGMA table_info(scores)').all().map((c) => c.name);
const needMigration = !scoresSql.includes('animal-crossing')
  || scoresSql.includes('space-pixel')
  || !oldCols.includes('animal');

if (needMigration) {
  console.log('Migrando base de datos: scores -> esquema actual...');
  const animalExpr = oldCols.includes('animal') ? 'animal' : 'NULL';
  db.exec(`
    PRAGMA foreign_keys = OFF;
    BEGIN;
    ALTER TABLE scores RENAME TO scores_old;
    CREATE TABLE scores (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id  INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      game       TEXT NOT NULL CHECK (game IN ('fruit-slash','space-nose','animal-crossing')),
      score      INTEGER NOT NULL CHECK (score >= 0 AND score <= 10000000),
      level      INTEGER NOT NULL DEFAULT 1 CHECK (level >= 1 AND level <= 999),
      animal     TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
    );
    INSERT INTO scores (player_id, game, score, level, animal, created_at)
      SELECT player_id,
             CASE WHEN game = 'space-pixel' THEN 'space-nose' ELSE game END,
             score, level, ${animalExpr}, created_at
      FROM scores_old;
    DROP TABLE scores_old;
    COMMIT;
    PRAGMA foreign_keys = ON;
  `);
  db.exec('CREATE INDEX IF NOT EXISTS idx_scores_game ON scores(game)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_scores_player ON scores(player_id)');
  console.log('Migración completa.');
}

const q = {
  findPlayerByName: db.prepare('SELECT id, nombre, curso FROM players WHERE lower(nombre) = lower(?) ORDER BY id ASC LIMIT 1'),
  insertPlayer: db.prepare('INSERT INTO players (nombre, curso) VALUES (?, ?)'),
  getPlayer: db.prepare('SELECT id, nombre, curso FROM players WHERE id = ?'),
  insertScore: db.prepare('INSERT INTO scores (player_id, game, score, level, animal) VALUES (?, ?, ?, ?, ?)'),
  bestBefore: db.prepare('SELECT COALESCE(MAX(score), 0) AS best FROM scores WHERE game = ?'),
  playerBestBefore: db.prepare('SELECT COALESCE(MAX(score), 0) AS best FROM scores WHERE game = ? AND player_id = ?'),
  countPlayers: db.prepare('SELECT COUNT(*) AS n FROM players'),
  countScores: db.prepare('SELECT COUNT(*) AS n FROM scores'),
  sumPoints: db.prepare('SELECT COALESCE(SUM(score), 0) AS n FROM scores'),
  rankingGeneral: db.prepare(`
    SELECT p.id, p.nombre, p.curso,
           COALESCE(MAX(CASE WHEN s.game = 'fruit-slash' THEN s.score END), 0) AS fruit,
           COALESCE(MAX(CASE WHEN s.game = 'space-nose'  THEN s.score END), 0) AS space,
           COALESCE(MAX(CASE WHEN s.game = 'animal-crossing' THEN s.score END), 0) AS crossing,
           COUNT(s.id) AS partidas
    FROM players p
    JOIN scores s ON s.player_id = p.id
    GROUP BY p.id
    ORDER BY (COALESCE(MAX(CASE WHEN s.game = 'fruit-slash' THEN s.score END), 0)
            + COALESCE(MAX(CASE WHEN s.game = 'space-nose'  THEN s.score END), 0)
            + COALESCE(MAX(CASE WHEN s.game = 'animal-crossing' THEN s.score END), 0)) DESC,
             p.nombre ASC
    LIMIT 10`),
  rankingGame: db.prepare(`
    SELECT p.id, p.nombre, p.curso,
           MAX(s.score) AS score,
           MAX(s.level) AS level,
           COUNT(s.id)  AS partidas
    FROM scores s
    JOIN players p ON p.id = s.player_id
    WHERE s.game = ?
    GROUP BY p.id
    ORDER BY MAX(s.score) DESC, p.nombre ASC
    LIMIT 10`),
  animalOfBest: db.prepare(`
    SELECT animal FROM scores
    WHERE player_id = ? AND game = ? AND score = ?
    ORDER BY id DESC LIMIT 1`),
  champion: db.prepare(`
    SELECT p.nombre, p.curso, MAX(s.score) AS score, MAX(s.level) AS level
    FROM scores s JOIN players p ON p.id = s.player_id
    WHERE s.game = ?
    GROUP BY p.id
    ORDER BY MAX(s.score) DESC
    LIMIT 1`),
  mostActive: db.prepare(`
    SELECT p.nombre, p.curso, COUNT(s.id) AS partidas
    FROM scores s JOIN players p ON p.id = s.player_id
    GROUP BY p.id
    ORDER BY COUNT(s.id) DESC
    LIMIT 1`),
  totalPointsGeneral: db.prepare(`
    SELECT COALESCE(SUM(mx), 0) AS n FROM (
      SELECT MAX(score) AS mx FROM scores GROUP BY player_id, game
    )`),
  allScores: db.prepare(`
    SELECT p.nombre, p.curso, s.game, s.score, s.level, s.animal, s.created_at
    FROM scores s JOIN players p ON p.id = s.player_id
    ORDER BY s.created_at DESC, s.id DESC`),
};

const GAMES = ['fruit-slash', 'space-nose', 'animal-crossing'];
const ANIMALS = ['chicken', 'cow', 'pig', 'sheep', 'duck', 'rabbit'];

// ------------------------------------------------------------ Validación ---
function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, maxLen);
}
// Letras (incl. tildes/ñ), números, espacios, puntos, guiones y paréntesis
const TEXT_RE = /^[\p{L}\p{N} .()\-°ºª]+$/u;

function isValidName(s) { return s.length >= 2 && TEXT_RE.test(s); }
// El curso ahora es opcional: puede venir vacío (registro solo con nombre completo)
function isValidCourse(s) { return s.length <= 30 && (s.length === 0 || TEXT_RE.test(s)); }

function sendError(res, status, message) {
  res.status(status).json({ ok: false, error: message });
}

/** IPv4 de la red local (para imprimir las URLs exactas al arrancar). */
function lanIPv4() {
  const VIRTUAL_RE = /virtual|vmware|vbox|hyper-v|vethernet|docker|loopback|bluetooth/i;
  const physical = [];
  const virtual = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) {
        (VIRTUAL_RE.test(name) ? virtual : physical).push(info.address);
      }
    }
  }
  return { physical, virtual };
}

// ----------------------------------------------------------------- App ------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

// Salud
app.get('/api/health', (req, res) => {
  res.json({ ok: true, players: q.countPlayers.get().n, scores: q.countScores.get().n });
});

// Registrar / recuperar jugador (solo nombre completo; el curso es opcional heredado)
app.post('/api/players', (req, res) => {
  const nombre = cleanText(req.body?.nombre, 60);
  const curso  = cleanText(req.body?.curso || '', 30);

  if (!isValidName(nombre)) return sendError(res, 400, 'Ingresá un nombre válido (mínimo 2 letras, sin símbolos raros).');
  if (!isValidCourse(curso)) return sendError(res, 400, 'Ingresá un curso válido (por ejemplo: 3° A).');

  const existing = q.findPlayerByName.get(nombre);
  if (existing) return res.json({ ok: true, player: existing, reused: true });

  try {
    const info = q.insertPlayer.run(nombre, curso);
    const player = q.getPlayer.get(Number(info.lastInsertRowid));
    res.status(201).json({ ok: true, player, reused: false });
  } catch (err) {
    // Carrera improbable: alguien insertó el mismo nombre en paralelo
    const again = q.findPlayerByName.get(nombre);
    if (again) return res.json({ ok: true, player: again, reused: true });
    console.error('Error insertando jugador:', err);
    sendError(res, 500, 'No se pudo registrar el jugador.');
  }
});

// Guardar partida
app.post('/api/scores', (req, res) => {
  const playerId = Number(req.body?.playerId);
  const game     = cleanText(req.body?.game, 20);
  const score    = Number(req.body?.score);
  const level    = Number(req.body?.level ?? 1);
  const animal   = cleanText(req.body?.animal || '', 20);

  if (!Number.isInteger(playerId) || playerId <= 0) return sendError(res, 400, 'Jugador inválido.');
  if (!GAMES.includes(game)) return sendError(res, 400, 'Juego desconocido.');
  if (!Number.isFinite(score) || score < 0 || score > 10000000) return sendError(res, 400, 'Puntaje inválido.');
  if (!Number.isInteger(level) || level < 1 || level > 999) return sendError(res, 400, 'Nivel inválido.');
  if (animal && !ANIMALS.includes(animal)) return sendError(res, 400, 'Animal desconocido.');

  const player = q.getPlayer.get(playerId);
  if (!player) return sendError(res, 404, 'El jugador no existe. Volvé a registrarte.');

  const scoreInt = Math.floor(score);
  const bestBefore = q.bestBefore.get(game).best;
  const playerBestBefore = q.playerBestBefore.get(game, playerId).best;

  q.insertScore.run(playerId, game, scoreInt, level, animal || null);

  res.status(201).json({
    ok: true,
    isGlobalRecord: scoreInt > 0 && scoreInt > bestBefore,
    isPersonalBest: scoreInt > playerBestBefore,
  });
});

// Ranking top 10
app.get('/api/ranking', (req, res) => {
  const game = cleanText(req.query?.game || 'general', 20);

  if (game === 'general') {
    const rows = q.rankingGeneral.all().map((r) => ({
      ...r,
      total: Number(r.fruit) + Number(r.space) + Number(r.crossing),
    }));
    return res.json({ ok: true, game, rows });
  }
  if (!GAMES.includes(game)) return sendError(res, 400, 'Juego desconocido.');

  const rows = q.rankingGame.all(game).map((r) => ({
    ...r,
    animal: (q.animalOfBest.get(r.id, game, r.score) || {}).animal || null,
  }));
  res.json({ ok: true, game, rows });
});

// Récords y estadísticas globales
app.get('/api/records', (req, res) => {
  const fruitChamp = q.champion.get('fruit-slash') || null;
  const noseChamp  = q.champion.get('space-nose') || null;
  const crossChamp = q.champion.get('animal-crossing') || null;
  const generalRows = q.rankingGeneral.all().map((r) => ({
    ...r,
    total: Number(r.fruit) + Number(r.space) + Number(r.crossing),
  }));
  const generalChamp = generalRows.length
    ? {
        nombre: generalRows[0].nombre, curso: generalRows[0].curso,
        total: generalRows[0].total, fruit: generalRows[0].fruit,
        space: generalRows[0].space, crossing: generalRows[0].crossing,
      }
    : null;

  res.json({
    ok: true,
    records: {
      fruitSlash: fruitChamp,
      spaceNose: noseChamp,
      animalCrossing: crossChamp,
      general: generalChamp,
      mostActive: q.mostActive.get() || null,
    },
    stats: {
      players: q.countPlayers.get().n,
      games: q.countScores.get().n,
      totalPoints: q.sumPoints.get().n,
      championPoints: q.totalPointsGeneral.get().n,
    },
  });
});

// Exportar todas las partidas en CSV (herramienta para docentes)
app.get('/api/export.csv', (req, res) => {
  const rows = q.allScores.all();
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    'nombre,curso,juego,puntaje,nivel,animal,fecha',
    ...rows.map((r) => [esc(r.nombre), esc(r.curso), esc(r.game), r.score, r.level, esc(r.animal), esc(r.created_at)].join(',')),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="pixel-arcade-partidas.csv"');
  res.send('﻿' + lines.join('\r\n'));
});

// Estáticos: el código siempre revalida (evita servir JS viejo en la feria);
// los modelos pesados de MediaPipe se cachean un día
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  setHeaders(res, filePath) {
    if (/\.(task|wasm|mjs)$/.test(filePath)) res.setHeader('Cache-Control', 'public, max-age=86400');
    else res.setHeader('Cache-Control', 'no-cache');
  },
}));

// 404 para API, fallback a index.html para el resto
app.use('/api', (req, res) => sendError(res, 404, 'Ruta no encontrada.'));
app.use((req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Error no controlado:', err);
  sendError(res, 500, 'Error interno del servidor.');
});

http.createServer(app).listen(PORT, '0.0.0.0', () => {
  const ips = lanIPv4();
  console.log('');
  console.log('  PIXEL ARCADE está en línea');
  console.log(`  →  En esta PC:  http://localhost:${PORT}`);
  for (const ip of ips.physical) {
    console.log(`  →  En la red:   http://${ip}:${PORT}`);
  }
  for (const ip of ips.virtual) {
    console.log(`  →  (adaptador virtual, ignorar)  http://${ip}:${PORT}`);
  }
  if (!ips.physical.length && !ips.virtual.length) {
    console.log('  →  No se detectó ninguna IP de red (¿Wi-Fi desconectado?)');
  }
  console.log(`  Base de datos: ${DB_PATH}`);
  if (!USE_HTTPS) {
    console.log('  Consejo: la cámara exige HTTPS fuera de localhost.');
    console.log('  Usá  node server.js --https  para servir también por HTTPS (:3443).');
  }
  console.log('');
});

// HTTPS autofirmado opcional: necesario para que la cámara funcione
// desde otros dispositivos de la red (Chrome trata http://IP como inseguro).
if (USE_HTTPS) {
  (async () => {
    try {
      const selfsigned = require('selfsigned');
      // selfsigned v5 devuelve una Promise
      const pems = await selfsigned.generate([{ name: 'commonName', value: 'PIXEL ARCADE' }], {
        days: 825,
        keySize: 2048,
        extensions: [
          { name: 'subjectAltName', altNames: [
            { type: 2, value: 'localhost' },
            { type: 7, ip: '127.0.0.1' },
            { type: 7, ip: '::1' },
          ] },
        ],
      });
      const httpsServer = https.createServer({ key: pems.private, cert: pems.cert }, app);
      httpsServer.on('tlsClientError', (err) => {
        // Suele ser simplemente el navegador cortando durante la advertencia de certificado
        if (process.env.DEBUG_TLS) console.error('TLS client error:', err.message);
      });
      httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
        const ips = lanIPv4();
        console.log(`  HTTPS →  En esta PC:  https://localhost:${HTTPS_PORT}`);
        for (const ip of ips.physical) {
          console.log(`  HTTPS →  En la red:   https://${ip}:${HTTPS_PORT}`);
        }
        for (const ip of ips.virtual) {
          console.log(`  HTTPS →  (adaptador virtual, ignorar)  https://${ip}:${HTTPS_PORT}`);
        }
        console.log('  La primera vez el navegador mostrará una advertencia de certificado:');
        console.log('  elegí "Avanzado" → "Continuar". La cámara funcionará igualmente.');
        console.log('');
      });
    } catch (err) {
      console.error('No se pudo iniciar el servidor HTTPS:', err.message);
      console.error('El servidor HTTP sigue funcionando con normalidad.');
    }
  })();
}
