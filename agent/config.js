// ─────────────────────────────────────────────────────────────
//  config.js  –  STUDENT AGENT CONFIGURATION
//
//  Reads overrides from agent/.env (if present), then process.env,
//  then the defaults below.
// ─────────────────────────────────────────────────────────────

const fs = require('fs');
const path = require('path');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv(path.join(__dirname, '.env'));

function intEnv(key, fallback) {
  const raw = process.env[key];
  if (raw === undefined || raw === '') return fallback;
  const n = parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

module.exports = {
  // ── Server ────────────────────────────────────────────────
  SERVER_IP:   process.env.SERVER_IP || '127.0.0.1',
  SERVER_PORT: intEnv('SERVER_PORT', 3001),

  // ── Heartbeat ─────────────────────────────────────────────
  HEARTBEAT_INTERVAL_MS: intEnv('HEARTBEAT_INTERVAL_MS', 5000),

  // ── Classification Thresholds ────────────────────────────
  IDLE_THRESHOLD_MS:     intEnv('IDLE_THRESHOLD_MS', 2 * 60 * 1000),
  OFFTASK_THRESHOLD_MS:  intEnv('OFFTASK_THRESHOLD_MS', 5 * 60 * 1000),
};
