/* Respaldo consistente de la base SQLite (seguro con el servidor en marcha).
 *
 * Uso dentro del contenedor:
 *   docker compose exec -T app node scripts/backup-db.js
 *
 * Variables opcionales:
 *   DB_PATH     ruta de la base (por defecto /app/data/pixel-arcade.db)
 *   BACKUP_DIR  carpeta destino (por defecto /app/data/backups)
 *   KEEP        cantidad de respaldos a conservar (por defecto 14)
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const dbPath = process.env.DB_PATH || '/app/data/pixel-arcade.db';
const backupDir = process.env.BACKUP_DIR || path.join(path.dirname(dbPath), 'backups');
const keep = Math.max(1, Number(process.env.KEEP) || 14);

if (!fs.existsSync(dbPath)) {
  console.error('No existe la base:', dbPath);
  process.exit(1);
}

fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const target = path.join(backupDir, `pixel-arcade-${stamp}.db`);

const db = new DatabaseSync(dbPath);
try {
  db.exec(`VACUUM INTO '${target.replace(/\\/g, '/')}'`);
} finally {
  db.close();
}

const size = (fs.statSync(target).size / 1024).toFixed(0);
console.log(`Respaldo creado: ${target} (${size} KB)`);

const old = fs
  .readdirSync(backupDir)
  .filter((f) => /^pixel-arcade-.*\.db$/.test(f))
  .sort()
  .slice(0, -keep);

for (const f of old) {
  fs.unlinkSync(path.join(backupDir, f));
  console.log('Respaldo viejo eliminado:', f);
}
