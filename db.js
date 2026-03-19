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

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_equipment (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      slot TEXT NOT NULL,
      item_name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      damage_bonus INTEGER NOT NULL DEFAULT 0,
      hp_bonus INTEGER NOT NULL DEFAULT 0,
      dodge_chance INTEGER NOT NULL DEFAULT 0,
      crit_chance INTEGER NOT NULL DEFAULT 0,
      lifesteal_percent INTEGER NOT NULL DEFAULT 0,
      double_strike_chance INTEGER NOT NULL DEFAULT 0,
      stun_chance INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE (telegram_id, slot)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_battle_sessions (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      enemy_name TEXT NOT NULL,
      enemy_hp INTEGER NOT NULL,
      enemy_max_hp INTEGER NOT NULL,
      enemy_damage INTEGER NOT NULL,
      enemy_xp_reward INTEGER NOT NULL,
      player_hp INTEGER NOT NULL,
      player_max_hp INTEGER NOT NULL,
      player_damage INTEGER NOT NULL,
      dodge_chance INTEGER NOT NULL DEFAULT 0,
      crit_chance INTEGER NOT NULL DEFAULT 0,
      lifesteal_percent INTEGER NOT NULL DEFAULT 0,
      double_strike_chance INTEGER NOT NULL DEFAULT 0,
      stun_chance INTEGER NOT NULL DEFAULT 0,
      last_attack_at TIMESTAMP NULL,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_loot_pending (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT UNIQUE NOT NULL,
      slot TEXT NOT NULL,
      item_name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      damage_bonus INTEGER NOT NULL DEFAULT 0,
      hp_bonus INTEGER NOT NULL DEFAULT 0,
      dodge_chance INTEGER NOT NULL DEFAULT 0,
      crit_chance INTEGER NOT NULL DEFAULT 0,
      lifesteal_percent INTEGER NOT NULL DEFAULT 0,
      double_strike_chance INTEGER NOT NULL DEFAULT 0,
      stun_chance INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_pending_rewards (
      id SERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      source TEXT NOT NULL,
      slot TEXT NOT NULL,
      item_name TEXT NOT NULL,
      rarity TEXT NOT NULL,
      damage_bonus INTEGER NOT NULL DEFAULT 0,
      hp_bonus INTEGER NOT NULL DEFAULT 0,
      dodge_chance INTEGER NOT NULL DEFAULT 0,
      crit_chance INTEGER NOT NULL DEFAULT 0,
      lifesteal_percent INTEGER NOT NULL DEFAULT 0,
      double_strike_chance INTEGER NOT NULL DEFAULT 0,
      stun_chance INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    );
  `);

  await pool.query("ALTER TABLE bp_battlepass ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1;");
  await pool.query("ALTER TABLE bp_battlepass ADD COLUMN IF NOT EXISTS xp INTEGER NOT NULL DEFAULT 0;");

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
