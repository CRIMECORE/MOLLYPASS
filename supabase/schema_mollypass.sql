-- MollyPass bot schema for Supabase PostgreSQL.
-- Run this script in Supabase SQL Editor against an empty database.

BEGIN;

CREATE TABLE IF NOT EXISTS bp_users (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  username TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bp_inventory (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT NOT NULL,
  item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bp_inventory_telegram_id
  ON bp_inventory (telegram_id);

CREATE TABLE IF NOT EXISTS bp_battlepass (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bp_player_stats (
  id SERIAL PRIMARY KEY,
  telegram_id BIGINT UNIQUE NOT NULL,
  hp INTEGER NOT NULL DEFAULT 100,
  damage INTEGER NOT NULL DEFAULT 10,
  armor INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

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

CREATE INDEX IF NOT EXISTS idx_bp_equipment_telegram_id
  ON bp_equipment (telegram_id);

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

CREATE INDEX IF NOT EXISTS idx_bp_pending_rewards_telegram_id
  ON bp_pending_rewards (telegram_id);

COMMIT;
