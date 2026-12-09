const { Pool } = require("pg");

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Please set process.env.DATABASE_URL before starting the app.");
}

// The supplied Supabase Session Pooler certificate is public; passwords stay in DATABASE_URL.
function createPoolConfig(databaseUrl, env=process.env) {
  const url = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) throw new Error("Invalid PostgreSQL protocol");
  const host = url.hostname.toLowerCase();
  const requireTls = /\.(supabase\.co|pooler\.supabase\.com|render\.com)$/.test(host) || env.DATABASE_TLS === "1";
  const rawCa = env.SUPABASE_SSL_CERT || "";
  const ca = rawCa ? (rawCa.includes("BEGIN CERTIFICATE") ? rawCa.replace(/\\n/g,"\n") : Buffer.from(rawCa,"base64").toString("utf8")) : undefined;
  if (ca && !ca.includes("BEGIN CERTIFICATE")) throw new Error("SUPABASE_SSL_CERT must contain a PEM certificate");
  // pg would otherwise replace the ssl object when sslmode is embedded in the URI.
  if (requireTls) for (const key of ["sslmode","sslrootcert","sslcert","sslkey","ssl"]) url.searchParams.delete(key);
  return { connectionString:url.toString(), ssl:requireTls?{rejectUnauthorized:true,...(ca?{ca}:{})}:undefined,
    max:5,connectionTimeoutMillis:10000,idleTimeoutMillis:30000 };
}
const pool = new Pool(createPoolConfig(DATABASE_URL));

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
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_mini_runs (
      telegram_id BIGINT PRIMARY KEY,
      run_id UUID,
      version INTEGER NOT NULL DEFAULT 0,
      state JSONB,
      result JSONB NOT NULL DEFAULT '{}',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  console.log("[DB] Initializing schema...");
  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_milestone_outbox (
      id BIGSERIAL PRIMARY KEY,
      telegram_id BIGINT NOT NULL,
      first_level INTEGER NOT NULL,
      levels INTEGER[] NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sending','sent','uncertain','failed')),
      next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      started_at TIMESTAMPTZ,
      sent_at TIMESTAMPTZ,
      telegram_message_id BIGINT,
      error_code TEXT,
      UNIQUE(telegram_id, first_level)
    );
  `);
  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_bp_milestone_outbox_pending ON bp_milestone_outbox(next_attempt_at, id) WHERE status='pending';
  `);


  await pool.query(`
    CREATE TABLE IF NOT EXISTS bp_admin_xp_grants (
      bot_id BIGINT NOT NULL,
      update_id BIGINT NOT NULL,
      admin_id BIGINT NOT NULL,
      player_id BIGINT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (bot_id, update_id)
    );
  `);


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
    CREATE INDEX IF NOT EXISTS idx_bp_inventory_telegram_id
    ON bp_inventory (telegram_id);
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
    CREATE INDEX IF NOT EXISTS idx_bp_equipment_telegram_id
    ON bp_equipment (telegram_id);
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

  await pool.query(`
    CREATE INDEX IF NOT EXISTS idx_bp_pending_rewards_telegram_id
    ON bp_pending_rewards (telegram_id);
  `);

  await pool.query("ALTER TABLE bp_battlepass ADD COLUMN IF NOT EXISTS level INTEGER NOT NULL DEFAULT 1;");
  await pool.query("ALTER TABLE bp_battlepass ADD COLUMN IF NOT EXISTS xp INTEGER NOT NULL DEFAULT 0;");
  await pool.query("ALTER TABLE bp_battle_sessions ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();");
  await pool.query("ALTER TABLE bp_pending_rewards ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW();");
  await pool.query("ALTER TABLE bp_pending_rewards ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();");

  console.log("[DB] Schema initialization complete");
}

async function getActiveBattleSession(telegramId) {
  const result = await pool.query(
    `
    SELECT *
    FROM bp_battle_sessions
    WHERE telegram_id = $1
    ORDER BY id DESC
    LIMIT 1
    `,
    [telegramId]
  );

  const battle = result.rows[0] || null;
  if (!battle) {
    return null;
  }

  const isStaleOrInvalid =
    battle.enemy_hp <= 0 ||
    battle.enemy_max_hp <= 0 ||
    battle.player_hp <= 0 ||
    battle.player_max_hp <= 0;

  if (isStaleOrInvalid) {
    await deleteBattleSession(telegramId);
    return null;
  }

  return battle;
}

async function deleteBattleSession(telegramId) {
  await pool.query("DELETE FROM bp_battle_sessions WHERE telegram_id = $1", [telegramId]);
}

async function deletePendingRewardById(id) {
  await pool.query("DELETE FROM bp_pending_rewards WHERE id = $1", [id]);
}

async function deletePendingRewardsForUser(telegramId) {
  await pool.query("DELETE FROM bp_pending_rewards WHERE telegram_id = $1", [telegramId]);
}

async function cleanupStaleTemporaryData() {
  const deletedBattleSessions = await pool.query(
    `
    DELETE FROM bp_battle_sessions
    WHERE created_at < NOW() - INTERVAL '24 hours'
    `
  );

  const deletedPendingRewards = await pool.query(
    `
    DELETE FROM bp_pending_rewards
    WHERE created_at < NOW() - INTERVAL '7 days'
      AND source NOT IN ('battlepass','miniapp')
    `
  );

  console.log(
    `[DB] Stale cleanup complete. battle_sessions=${deletedBattleSessions.rowCount}, pending_rewards=${deletedPendingRewards.rowCount}`
  );
}

async function closeDb() {
  await pool.end();
  console.log("[DB] Pool closed");
}

module.exports = {
  pool,
  initDb,
  testConnection,
  closeDb,
  getActiveBattleSession,
  deleteBattleSession,
  deletePendingRewardById,
  deletePendingRewardsForUser,
  cleanupStaleTemporaryData
};
