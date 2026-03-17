const { Pool } = require("pg");

const DATABASE_URL = process.env.DATABASE_URL;
const DB_PREFIX = "bp_";

const TABLES = {
  users: `${DB_PREFIX}users`,
  inventory: `${DB_PREFIX}inventory`,
  battlepass: `${DB_PREFIX}battlepass`,
  playerStats: `${DB_PREFIX}player_stats`,
  gameState: `${DB_PREFIX}game_state`,
  loot: `${DB_PREFIX}loot`,
};

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Set it in environment variables.");
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes("localhost")
    ? false
    : {
        rejectUnauthorized: false,
      },
});

async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLES.users} (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      username TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLES.inventory} (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      item_name TEXT NOT NULL,
      quantity INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLES.battlepass} (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      level INTEGER NOT NULL DEFAULT 1,
      xp INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLES.playerStats} (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      hp INTEGER NOT NULL DEFAULT 100,
      damage INTEGER NOT NULL DEFAULT 10,
      armor INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLES.gameState} (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      state JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${TABLES.loot} (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      loot_name TEXT NOT NULL,
      rarity TEXT,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT NOW()
    );
  `);
}

async function closeDb() {
  await pool.end();
}

module.exports = {
  pool,
  initDb,
  closeDb,
  DB_PREFIX,
  TABLES,
};
