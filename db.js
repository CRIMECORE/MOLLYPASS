const { Pool } = require("pg");

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Please set process.env.DATABASE_URL before starting the app.");
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes("render.com") ? { rejectUnauthorized: false } : false
});

async function testConnection() {
  const client = await pool.connect();
  try {
    await client.query("SELECT NOW()");
    console.log("[DB] Connection successful");
  } finally {
    client.release();
  }
}

async function initDb() {
  console.log("[DB] Initializing schema...");

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_users (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      username TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_inventory (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      item_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_battlepass (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      xp INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_player_stats (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      hp INTEGER NOT NULL DEFAULT 100,
      damage INTEGER NOT NULL DEFAULT 10,
      armor INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  console.log("[DB] Schema initialization complete");
}

async function closeDb() {
  await pool.end();
  console.log("[DB] Pool closed");
}

module.exports = {
  pool,
  initDb,
  testConnection,
  closeDb
};
