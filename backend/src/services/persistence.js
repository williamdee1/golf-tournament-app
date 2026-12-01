const fs = require('fs');
const path = require('path');

// ── PostgreSQL (production on Railway) ──────────────────────────────────────
let pool = null;
if (process.env.DATABASE_URL) {
  const { Pool } = require('pg');
  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false }
  });
  console.log('🐘 PostgreSQL persistence enabled');
} else {
  console.log('📁 File-system persistence enabled (local dev)');
}

// ── File-system fallback (local dev) ────────────────────────────────────────
const DATA_DIR = path.join(__dirname, '../../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// A corrupt file throws rather than returning the default, which the next save would write over it
const fileLoad = (filename, defaultValue) => {
  const filePath = path.join(DATA_DIR, filename);
  if (!fs.existsSync(filePath)) return defaultValue;
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  console.log(`📂 Loaded ${filename} (${Array.isArray(data) ? data.length : Object.keys(data).length} entries)`);
  return data;
};

const fileSave = (filename, data) => {
  fs.writeFileSync(path.join(DATA_DIR, filename), JSON.stringify(data, null, 2), 'utf8');
};

// ── Public API ───────────────────────────────────────────────────────────────

const initialize = async () => {
  if (pool) {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS app_data (
        key VARCHAR(255) PRIMARY KEY,
        value JSONB NOT NULL
      )
    `);
    console.log('✅ PostgreSQL app_data table ready');
  }
};

// Load errors are not caught: starting with the empty default would make the next save
// overwrite the real data, so it's better for the server to fail to start (Railway restarts it).
const load = async (key, defaultValue) => {
  if (pool) {
    const result = await pool.query('SELECT value FROM app_data WHERE key = $1', [key]);
    if (result.rows.length > 0) {
      const data = result.rows[0].value;
      console.log(`📂 Loaded ${key} from PostgreSQL (${Array.isArray(data) ? data.length : Object.keys(data).length} entries)`);
      return data;
    }
    return defaultValue;
  } else {
    return fileLoad(key + '.json', defaultValue);
  }
};

const write = async (key, data) => {
  if (pool) {
    await pool.query(
      `INSERT INTO app_data (key, value) VALUES ($1, $2::jsonb)
       ON CONFLICT (key) DO UPDATE SET value = $2::jsonb`,
      [key, JSON.stringify(data)]
    );
  } else {
    fileSave(key + '.json', data);
  }
};

// Writes for a key run one at a time, and saves requested while one is running collapse into
// a single write of the latest data, so an older snapshot can never land after a newer one.
// Resolves true once the data is written, or false if the write failed (the error is logged).
const saveQueues = {};

const save = (key, data) => {
  const queue = saveQueues[key] || (saveQueues[key] = { running: null, dirty: false, data: null });
  queue.data = data;
  queue.dirty = true;
  if (!queue.running) {
    queue.running = (async () => {
      try {
        while (queue.dirty) {
          queue.dirty = false;
          await write(key, queue.data);
        }
        return true;
      } catch (err) {
        console.error(`❌ Could not save ${key}:`, err.message);
        return false;
      } finally {
        queue.running = null;
      }
    })();
  }
  return queue.running;
};

module.exports = { initialize, load, save, usesDatabase: !!pool };
