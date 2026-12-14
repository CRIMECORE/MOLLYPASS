const express = require("express");
const path = require("node:path");
const { createHmac, timingSafeEqual } = require("node:crypto");
const { Telegraf, Markup } = require("telegraf");
const {
  initDb,
  testConnection,
  closeDb,
  pool,
  getActiveBattleSession,
  deleteBattleSession,
  deletePendingRewardById,
  cleanupStaleTemporaryData
} = require("./db");

const BOT_TOKEN = process.env.BOT_TOKEN;
const PORT = Number(process.env.PORT) || 3000;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const WEBHOOK_PATH = "/telegram/webhook";
const FULL_WEBHOOK_URL = RENDER_EXTERNAL_URL
  ? `${RENDER_EXTERNAL_URL.replace(/\/$/, "")}${WEBHOOK_PATH}`
  : null;

if (!BOT_TOKEN) throw new Error("BOT_TOKEN must be set in the environment");
const ADMIN_USERNAME = "crazygamegirl";
const configuredAdminId = String(process.env.MOLLYPASS_ADMIN_ID || "").trim();
const ADMIN_ID = /^[1-9]\d{0,15}$/.test(configuredAdminId) && Number.isSafeInteger(Number(configuredAdminId))
  ? configuredAdminId : null;
const WEBHOOK_SECRET = createHmac("sha256", BOT_TOKEN).update("mollypass:telegram:webhook:v1").digest("hex");
function miniAppLaunchUrl() {
  const domain = String(process.env.DOMAIN || "").trim();
  let publicBase = RENDER_EXTERNAL_URL || (domain ? (/^https?:\/\//i.test(domain) ? domain : "https://" + domain) : "");
  if (!publicBase && process.env.WEBHOOK_URL) {
    try { publicBase = new URL(process.env.WEBHOOK_URL).origin; } catch {}
  }
  const raw = process.env.MINI_APP_URL || (publicBase ? publicBase.replace(/\/$/, "") + "/miniapp" : "");
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

const bot = new Telegraf(BOT_TOKEN);
const app = express();

const MENU_TEXT = "Welcome to Molly BattlePass";
const MENU_IMAGE_URL = "https://i.postimg.cc/ZKLjgc2G/photo-2026-03-20-02-58-15.jpg";
const INVENTORY_IMAGE_URL = "https://i.postimg.cc/K8kkLcPq/photo-2026-03-20-02-58-18.jpg";
const REWARDS_IMAGE_URL = "https://i.postimg.cc/NjHFFJYc/photo-2026-03-20-02-58-18-(2).jpg";
const CHEST_IMAGE_URL = "https://i.postimg.cc/NjHFFJYc/photo-2026-03-20-02-58-18-(2).jpg";
const QUEST_IMAGE_URL = "https://i.postimg.cc/SRrLnGCq/photo-2026-03-24-16-09-10.jpg";
const CHEST_SPAWN_CHANCE_PERCENT = 25;
const QUEST_EVENT_CHANCE_PERCENT = 20;
const QUEST_STAGE_SUCCESS_CHANCES = [80, 70, 60];
const QUEST_CLEAR_XP_REWARD = 70;
const QUEST_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const ENEMY_IMAGE_URLS = {
  Skeleton: "https://i.postimg.cc/x1x5jdf2/photo-2026-03-20-02-58-15-(2).jpg",
  Goblin: "https://i.postimg.cc/VsqFrgfR/photo-2026-03-20-02-58-15-(3).jpg",
  Orc: "https://i.postimg.cc/PqvWtzVD/photo-2026-03-20-02-58-16.jpg",
  "Dark Elf": "https://i.postimg.cc/pX0zz1gH/photo-2026-03-20-02-58-16-(2).jpg",
  "Evil Spirit": "https://i.postimg.cc/LsPPd4hz/photo-2026-03-20-02-58-17.jpg"
};

const MENU_ITEMS = [
  { text: "🎮 Play", action: "play" },
  { text: "🎒 Inventory", action: "inventory" },
  { text: "⭐ Battle Pass Level", action: "battlepass" },
  { text: "🎁 Rewards", action: "rewards" },
  { text: "📜 Rules", action: "rules" }
];

const BASE_PLAYER_STATS = {
  hp: 100,
  damage: 10,
  dodgeChance: 0,
  critChance: 0,
  lifestealPercent: 0,
  doubleStrikeChance: 0,
  stunChance: 0
};

const ENEMIES = [
  { name: "Skeleton", chance: 45, hpMin: 10, hpMax: 45, damageMin: 5, damageMax: 15, xpReward: 10 },
  { name: "Goblin", chance: 30, hpMin: 50, hpMax: 100, damageMin: 16, damageMax: 25, xpReward: 15 },
  { name: "Orc", chance: 15, hpMin: 160, hpMax: 200, damageMin: 30, damageMax: 50, xpReward: 30 },
  { name: "Dark Elf", chance: 7, hpMin: 250, hpMax: 350, damageMin: 70, damageMax: 120, xpReward: 50 },
  { name: "Evil Spirit", chance: 3, hpMin: 400, hpMax: 500, damageMin: 150, damageMax: 200, xpReward: 70 }
];

const DUNGEON_QUESTS = [
  {
    key: "old_forge",
    title: "Old Forge",
    stages: [
      {
        text: `You find an ancient forge.
The flames went out long ago… but the heat still lingers.

In front of you:
🔥 A smoldering furnace
🪜 Tool racks
🌉 A narrow metal bridge`,
        actions: ["Approach the furnace", "Inspect the racks", "Cross the bridge"]
      },
      {
        text: `You move deeper into the forge.
The walls are covered with marks from old blows.

You see:
🕳 A descent into an underground hall
⚙ Mechanisms of ancient bellows
🚪 A heavy iron door`,
        actions: ["Go downstairs", "Inspect the mechanisms", "Open the door"]
      },
      {
        text: `You enter an armory hall.
The energy of battle still hangs in the air.

In front of you:
🗡 A weapon stand
📦 A sealed chest
🌑 A dark passage`,
        actions: ["Take a weapon", "Open the chest", "Enter the passage"]
      }
    ],
    finalText: `You step into Danila's corridors.
The silence here feels safe.

You survived this trial.`,
    deathTexts: [
      "Metal sings in the dark. Then—silence. The forge claims you.",
      "Old chains ring one final time. Your story ends in smoke.",
      "The warmth dies in an instant. Only your blood trail remains in the forge.",
      "You take a step—and the world folds into darkness. There is no way back."
    ]
  },
  {
    key: "forgotten_cells",
    title: "Cells of the Forgotten",
    stages: [
      {
        text: `You find an old prison.
Whispers rise from the depths.

In front of you:
⬇ A stone staircase downward
🚪 A half-open cell
💀 A narrow bone tunnel`,
        actions: ["Go downstairs", "Enter the cell", "Take the tunnel"]
      },
      {
        text: `You discover an execution hall.
Ancient symbols are carved into the floor.

In front of you:
🩸 An altar
🎚 An old lever
🌉 A gallery above a pit`,
        actions: ["Inspect the altar", "Pull the lever", "Walk the gallery"]
      },
      {
        text: `A ghost appears before you.

It does not attack.
It only watches.`,
        actions: ["Hold its gaze", "Prepare for battle", "Walk past it"]
      }
    ],
    finalText: `The ghost fades away.
An exit stands before you.

You reach Danila's corridors.`,
    deathTexts: [
      "The whispers grow louder until your mind is torn apart.",
      "Stone walls close in. The prison accepts a new inmate.",
      "Symbols ignite under your feet, and you vanish into the dark.",
      "Ghostly cold pierces your chest. Your heart stops."
    ]
  },
  {
    key: "spider_catacombs",
    title: "Spider Catacombs",
    stages: [
      {
        text: `You enter sticky tunnels.
Every step sounds far too loud.`,
        actions: ["Burn the webs", "Move quietly", "Sprint forward"]
      },
      {
        text: "You discover a nest.",
        actions: ["Inspect the eggs", "Move along the wall", "Hide behind a rock"]
      },
      {
        text: "A massive chasm opens before you.",
        actions: ["Run and jump", "Climb down", "Walk the narrow ledge"]
      }
    ],
    finalText: `You make your way out of the catacombs.

A message is carved into the wall:
'Not everyone makes it.'`,
    deathTexts: [
      "Webbing tightens around your neck. Air runs out before fear does.",
      "Mandibles click from the dark. The catacombs devour you whole.",
      "Stone slips from beneath your feet. The fall outlasts your life.",
      "Silence is torn by rustling. A moment later, you are part of the nest."
    ]
  }
];

const LOOT_CHANCE_PERCENT = 45;


const BP_XP_PER_LEVEL = [
  10, 20, 40, 70, 110, 160, 230, 330, 530,
  800, 1000, 1200, 1400, 1850,
  1200, 1400, 1500, 1700, 1950,
  2300, 2700, 3100, 3500, 3900,
  3500, 4200, 4700, 5200, 5650,
  6000, 7000, 7800, 8500, 9450,
  5000, 5700, 6200, 6800, 7300,
  11000, 12500, 14000, 15500, 16750,
  9000, 10000, 11000, 11750, 12500,
  15000, 17000, 19000, 20500, 21500,
  25000, 28500, 31500, 34000, 36000,
  35000, 38000, 41000, 43000, 44500,
  42000, 45000, 47000, 49000, 49500,
  75000, 90000, 102000, 112000, 118000,
  119000, 118000, 115000, 112000, 109000,
  100000, 90000, 84000, 78000, 72000,
  67000, 65000, 65000, 65000, 64000,
  64000, 64000, 65000, 67000, 70000,
  74000, 76000, 80000, 85000, 105000
];

const CONTENT_REWARD_NAMES = {
  2: "Sexy pic",
  5: "Stockings pic",
  10: "Bikini pic",
  15: "Feet pic",
  20: "Butt in panties pic",
  25: "1 Free Wheel Spin",
  30: "Nude boobs",
  35: "BJ pic",
  40: "Bare butt",
  45: "BJ video",
  50: "Foot job video",
  55: "Pussy pic",
  60: "Pussy play video",
  65: "Dildo ride video",
  70: "Anal video",
  80: "Custom video",
  90: "Non-nude video call",
  100: "Nude video call"
};

const CONTENT_REWARD_LEVELS = new Set(Object.keys(CONTENT_REWARD_NAMES).map(Number));

const LOOT_RARITY_WEIGHTS = [
  { rarity: "⚪️ Common", chance: 50 },
  { rarity: "🔵 Rare", chance: 32 },
  { rarity: "🟣 Epic", chance: 12 },
  { rarity: "🔴 Legendary", chance: 5 },
  { rarity: "🟡 Mythic", chance: 1 }
];

const ITEMS_BY_RARITY = {
  "⚪️ Common": [
    { slot: "weapon", itemName: "Wooden Sword", damageBonus: 15 },
    { slot: "weapon", itemName: "Knife", damageBonus: 20 },
    { slot: "weapon", itemName: "Goblin Dagger", damageBonus: 30 },
    { slot: "helmet", itemName: "Blacksmith Cap", dodgeChance: 5 },
    { slot: "helmet", itemName: "Skeleton Skull", dodgeChance: 5 },
    { slot: "armor", itemName: "Guard Armor", hpBonus: 20 },
    { slot: "armor", itemName: "Steel Armor", hpBonus: 25 },
    { slot: "pet", itemName: "Cat", critChance: 5 },
    { slot: "pet", itemName: "Spider", critChance: 10 }
  ],
  "🔵 Rare": [
    { slot: "weapon", itemName: "Axe", damageBonus: 35 },
    { slot: "weapon", itemName: "Bow", damageBonus: 35 },
    { slot: "weapon", itemName: "Water Staff", damageBonus: 40 },
    { slot: "weapon", itemName: "Sword", damageBonus: 45 },
    { slot: "weapon", itemName: "Ice Sword", damageBonus: 50 },
    { slot: "weapon", itemName: "Fire Staff", damageBonus: 60 },
    { slot: "weapon", itemName: "Elven Bow", damageBonus: 60 },
    { slot: "weapon", itemName: "Fire Sword", damageBonus: 60 },
    { slot: "helmet", itemName: "Guard Helmet", dodgeChance: 15 },
    { slot: "helmet", itemName: "Steel Helmet", dodgeChance: 15 },
    { slot: "helmet", itemName: "Mercenary Helmet", dodgeChance: 20 },
    { slot: "armor", itemName: "Elven Armor", hpBonus: 30 },
    { slot: "armor", itemName: "Orc Armor", hpBonus: 30 },
    { slot: "armor", itemName: "Dragon Armor", hpBonus: 35 },
    { slot: "armor", itemName: "Mercenary Armor", hpBonus: 40 },
    { slot: "pet", itemName: "Goblin", critChance: 15 },
    { slot: "pet", itemName: "Wolf", critChance: 20 },
    { slot: "spell", itemName: "Vampirism I", lifestealPercent: 15 },
    { slot: "spell", itemName: "Wind Touch I", doubleStrikeChance: 25 }
  ],
  "🟣 Epic": [
    { slot: "weapon", itemName: "Crossbow", damageBonus: 65 },
    { slot: "weapon", itemName: "Cursed Sword", damageBonus: 70 },
    { slot: "weapon", itemName: "Dragon Sword", damageBonus: 75 },
    { slot: "weapon", itemName: "Cursed Bow", damageBonus: 80 },
    { slot: "helmet", itemName: "Dragon Helmet", dodgeChance: 25 },
    { slot: "helmet", itemName: "Enchanted Helmet", dodgeChance: 30 },
    { slot: "armor", itemName: "Paladin Armor", hpBonus: 50 },
    { slot: "armor", itemName: "Enchanted Armor", hpBonus: 70 },
    { slot: "armor", itemName: "Ghost Armor", hpBonus: 100 },
    { slot: "pet", itemName: "Fire Elemental", critChance: 25 },
    { slot: "spell", itemName: "Vampirism II", lifestealPercent: 30 },
    { slot: "spell", itemName: "Wind Touch II", doubleStrikeChance: 50 },
    { slot: "spell", itemName: "Gorgon Eyes", stunChance: 30 }
  ],
  "🔴 Legendary": [
    { slot: "weapon", itemName: "Lightning Staff", damageBonus: 90 },
    { slot: "weapon", itemName: "Dark Staff", damageBonus: 100 },
    { slot: "weapon", itemName: "Light Staff", damageBonus: 110 },
    { slot: "weapon", itemName: "Ghost Sword", damageBonus: 130 },
    { slot: "helmet", itemName: "Dark Helmet", dodgeChance: 35 },
    { slot: "helmet", itemName: "Light Helmet", dodgeChance: 40 },
    { slot: "armor", itemName: "Vampire Armor", hpBonus: 150 },
    { slot: "armor", itemName: "Dark Armor", hpBonus: 200 },
    { slot: "pet", itemName: "Electric Elemental", critChance: 30 },
    { slot: "pet", itemName: "Dark Elemental", critChance: 40 },
    { slot: "spell", itemName: "Vampirism III", lifestealPercent: 50 }
  ],
  "🟡 Mythic": [
    { slot: "weapon", itemName: "Thunder Bow", damageBonus: 150 },
    { slot: "weapon", itemName: "God Blade", damageBonus: 200 },
    { slot: "helmet", itemName: "God Helmet", dodgeChance: 50 },
    { slot: "armor", itemName: "Light Armor", hpBonus: 250 },
    { slot: "armor", itemName: "God Armor", hpBonus: 350 },
    { slot: "pet", itemName: "Light Elemental", critChance: 50 }
  ]
};

const SLOT_META = {
  weapon: { icon: "⚔️", title: "Weapon" },
  helmet: { icon: "🪖", title: "Helmet" },
  armor: { icon: "🛡", title: "Armor" },
  pet: { icon: "🐾", title: "Pet" },
  spell: { icon: "✨", title: "Spell" }
};


function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function chanceRoll(percent) {
  return Math.random() * 100 < percent;
}

function normalizeUsername(username) {
  if (!username) return null;
  return username.replace(/^@/, "").trim().toLowerCase();
}

function isAdmin(ctx) {
  return !!ADMIN_ID && ctx.chat?.type === "private" && String(ctx.from?.id) === ADMIN_ID && normalizeUsername(ctx.from?.username) === ADMIN_USERNAME;
}

function getRarityEmoji(rarity) {
  if (!rarity) return "";
  return String(rarity).split(" ")[0] || "";
}

function formatItemDisplayName(itemName, rarity) {
  const emoji = getRarityEmoji(rarity);
  return emoji ? `${emoji} ${itemName}` : itemName;
}

function weightedPick(entries) {
  const total = entries.reduce((sum, entry) => sum + entry.chance, 0);
  const roll = Math.random() * total;
  let running = 0;

  for (const entry of entries) {
    running += entry.chance;
    if (roll < running) {
      return entry;
    }
  }

  return entries[entries.length - 1];
}

function buildMainMenuKeyboard() {
  return Markup.inlineKeyboard(MENU_ITEMS.map((item) => [Markup.button.callback(item.text, item.action)]));
}

function buildBattleKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("⚔️ Attack", "attack")],
    [Markup.button.callback("🏃 Run", "run")]
  ]);
}

function buildBackKeyboard() {
  return Markup.inlineKeyboard([[Markup.button.callback("🔙 Back", "back")]]);
}

function buildQuestStageKeyboard(questKey, stage, token, actions) {
  return Markup.inlineKeyboard(
    actions.map((action, index) => [Markup.button.callback(action, `quest:${questKey}:${stage}:${index}:${token}`)])
  );
}

function buildBattlePassKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("💰 Buy EXP", "buy_exp")],
    [Markup.button.callback("🔙 Back", "back")]
  ]);
}

function buildBuyExpKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback("💙 OnlyFans", "buy_exp_onlyfans")],
    [Markup.button.callback("💜 Fansly", "buy_exp_fansly")],
    [Markup.button.callback("🔙 Back", "back_to_battlepass")]
  ]);
}

function buildBuyExpPlatformBackKeyboard() {
  return Markup.inlineKeyboard([[Markup.button.callback("🔙 Back", "buy_exp")]]);
}

function pickRandomEntry(entries) {
  if (!entries || !entries.length) return null;
  return entries[randomInt(0, entries.length - 1)];
}

function generateQuestToken() {
  return Math.random().toString(36).slice(2, 8);
}

function getQuestTemplateByKey(questKey) {
  return DUNGEON_QUESTS.find((quest) => quest.key === questKey) || null;
}

const questSessions = new Map();

function isQuestSessionExpired(session) {
  return !session || Date.now() - session.updatedAt > QUEST_SESSION_TTL_MS;
}

async function getActiveQuestSession(telegramId) {
  const session = questSessions.get(telegramId);
  if (!session) return null;
  if (isQuestSessionExpired(session)) {
    questSessions.delete(telegramId);
    return null;
  }
  return session;
}

async function upsertQuestSession(telegramId, questKey, stage, currentToken) {
  const session = {
    telegram_id: telegramId,
    quest_key: questKey,
    stage,
    current_token: currentToken,
    updatedAt: Date.now()
  };
  questSessions.set(telegramId, session);
  return session;
}

async function deleteQuestSession(telegramId) {
  questSessions.delete(telegramId);
}

async function sendPhotoWithCaption(ctx, photoUrl, caption, extra = {}) {
  try {
    await ctx.replyWithPhoto(photoUrl, { caption, ...extra });
  } catch (error) {
    console.error("[PHOTO] Failed to send photo, fallback to text:", error.message);
    await ctx.reply(caption, extra.reply_markup ? { reply_markup: extra.reply_markup } : undefined);
  }
}

function buildLootKeyboard(rewardId = null) {
  const pickupAction = rewardId ? `loot_pickup:${rewardId}` : "loot_pickup";
  const discardAction = rewardId ? `loot_discard:${rewardId}` : "loot_discard";

  return Markup.inlineKeyboard([
    [Markup.button.callback("✅ Pick up", pickupAction)],
    [Markup.button.callback("🗑 Discard", discardAction)]
  ]);
}

function formatItemStats(item) {
  const parts = [];
  if (item.damage_bonus || item.damageBonus) parts.push(`+${item.damage_bonus ?? item.damageBonus} damage`);
  if (item.hp_bonus || item.hpBonus) parts.push(`+${item.hp_bonus ?? item.hpBonus} HP`);
  if (item.dodge_chance || item.dodgeChance) parts.push(`${item.dodge_chance ?? item.dodgeChance}% dodge chance`);
  if (item.crit_chance || item.critChance) parts.push(`${item.crit_chance ?? item.critChance}% crit chance`);
  if (item.lifesteal_percent || item.lifestealPercent) parts.push(`${item.lifesteal_percent ?? item.lifestealPercent}% lifesteal`);
  if (item.double_strike_chance || item.doubleStrikeChance) parts.push(`${item.double_strike_chance ?? item.doubleStrikeChance}% chance to strike twice`);
  if (item.stun_chance || item.stunChance) parts.push(`${item.stun_chance ?? item.stunChance}% chance to stun`);
  return parts.length > 0 ? parts.join(", ") : "No bonus";
}

async function requireUsernameForGameplay(ctx) {
  if (ctx.from?.username) {
    return true;
  }

  await ctx.reply(
    "You must set a Telegram username before playing.\nGo to Telegram Settings → Username and create one."
  );
  return false;
}

async function ensureUser(telegramId, username) {
  await pool.query(
    `
    INSERT INTO bp_users (telegram_id, username)
    VALUES ($1, $2)
    ON CONFLICT (telegram_id)
    DO UPDATE SET username = EXCLUDED.username, updated_at = NOW()
    `,
    [telegramId, username || null]
  );
}

async function ensureBattlePass(telegramId) {
  await pool.query(
    `
    INSERT INTO bp_battlepass (telegram_id, level, xp)
    VALUES ($1, 1, 0)
    ON CONFLICT (telegram_id)
    DO NOTHING
    `,
    [telegramId]
  );
}

async function getEquipmentStats(telegramId, db = pool) {
  const equipmentResult = await db.query(
    `
    SELECT slot, item_name, rarity, damage_bonus, hp_bonus, dodge_chance, crit_chance, lifesteal_percent, double_strike_chance, stun_chance
    FROM bp_equipment
    WHERE telegram_id = $1
    `,
    [telegramId]
  );

  const stats = { ...BASE_PLAYER_STATS };

  for (const item of equipmentResult.rows) {
    stats.damage += item.damage_bonus;
    stats.hp += item.hp_bonus;
    stats.dodgeChance += item.dodge_chance;
    stats.critChance += item.crit_chance;
    stats.lifestealPercent += item.lifesteal_percent;
    stats.doubleStrikeChance += item.double_strike_chance;
    stats.stunChance += item.stun_chance;
  }

  return stats;
}

function createEnemy() {
  const chosen = weightedPick(ENEMIES);
  const hp = randomInt(chosen.hpMin, chosen.hpMax);
  const damage = randomInt(chosen.damageMin, chosen.damageMax);

  return {
    name: chosen.name,
    hp,
    maxHp: hp,
    damage,
    xpReward: chosen.xpReward
  };
}

async function openMainMenu(ctx) {
  console.log("Main menu opened");
  await sendPhotoWithCaption(ctx, MENU_IMAGE_URL, MENU_TEXT, {
    reply_markup: buildMainMenuKeyboard().reply_markup
  });
}

function startSelfPing() {
  if (!RENDER_EXTERNAL_URL) {
    return;
  }

  const healthUrl = `${RENDER_EXTERNAL_URL.replace(/\/$/, "")}/health`;

  setInterval(async () => {
    try {
      await fetch(healthUrl);
      console.log("Self ping success");
    } catch (error) {
      console.log("Self ping error", error.message);
    }
  }, 5 * 60 * 1000);
}

function cleanupStaleQuestSessions() {
  for (const [telegramId, session] of questSessions.entries()) {
    if (isQuestSessionExpired(session)) {
      questSessions.delete(telegramId);
    }
  }
}

async function startBattle(ctx) {
  const telegramId = ctx.from.id;
  const username = ctx.from.username || null;

  await ensureUser(telegramId, username);
  await deleteBattleSession(telegramId);

  if (chanceRoll(CHEST_SPAWN_CHANCE_PERCENT)) {
    const { rarity, item } = rollRandomItemReward();
    const rewardId = await createPendingReward(telegramId, "chest", item, rarity);
    await sendPhotoWithCaption(
      ctx,
      CHEST_IMAGE_URL,
      `You found a mysterious chest!\nInside you discovered: ${formatItemDisplayName(item.itemName, rarity)}`,
      { reply_markup: buildLootKeyboard(rewardId).reply_markup }
    );
    return;
  }

  const playerStats = await getEquipmentStats(telegramId);
  const enemy = createEnemy();

  await pool.query(
    `
    INSERT INTO bp_battle_sessions (
      telegram_id, enemy_name, enemy_hp, enemy_max_hp, enemy_damage, enemy_xp_reward,
      player_hp, player_max_hp, player_damage, dodge_chance, crit_chance,
      lifesteal_percent, double_strike_chance, stun_chance, last_attack_at, updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NULL, NOW())
    `,
    [
      telegramId,
      enemy.name,
      enemy.hp,
      enemy.maxHp,
      enemy.damage,
      enemy.xpReward,
      playerStats.hp,
      playerStats.hp,
      playerStats.damage,
      playerStats.dodgeChance,
      playerStats.critChance,
      playerStats.lifestealPercent,
      playerStats.doubleStrikeChance,
      playerStats.stunChance
    ]
  );

  const enemyImageUrl = ENEMY_IMAGE_URLS[enemy.name];
  const enemyCaption = `You encountered ${enemy.name}! The battle begins!\n\nEnemy HP: ${enemy.hp}/${enemy.maxHp}\nEnemy Damage: ${enemy.damage}`;
  if (enemyImageUrl) {
    await sendPhotoWithCaption(ctx, enemyImageUrl, enemyCaption, {
      reply_markup: buildBattleKeyboard().reply_markup
    });
    return;
  }

  await ctx.reply(enemyCaption, buildBattleKeyboard());
}

async function sendQuestStage(ctx, questSession) {
  const questTemplate = getQuestTemplateByKey(questSession.quest_key);
  if (!questTemplate) {
    await deleteQuestSession(ctx.from.id);
    await ctx.reply("The quest is corrupted and was reset. Please try again.", buildBackKeyboard());
    return;
  }

  const stageIndex = questSession.stage - 1;
  const stage = questTemplate.stages[stageIndex];
  if (!stage) {
    await deleteQuestSession(ctx.from.id);
    await ctx.reply("Quest stage not found. The quest state was reset.", buildBackKeyboard());
    return;
  }

  await sendPhotoWithCaption(
    ctx,
    QUEST_IMAGE_URL,
    `🕯 ${questTemplate.title} — Stage ${questSession.stage}/3\n\n${stage.text}`,
    {
      reply_markup: buildQuestStageKeyboard(
        questTemplate.key,
        questSession.stage,
        questSession.current_token,
        stage.actions
      ).reply_markup
    }
  );
}

async function startDungeonQuest(ctx) {
  const telegramId = ctx.from.id;
  const questTemplate = pickRandomEntry(DUNGEON_QUESTS);
  const token = generateQuestToken();
  const session = await upsertQuestSession(telegramId, questTemplate.key, 1, token);
  await sendQuestStage(ctx, session);
}

async function processDungeonQuestChoice(ctx, questKey, stage, actionIndex, token) {
  const telegramId = ctx.from.id;
  const activeQuest = await getActiveQuestSession(telegramId);

  if (!activeQuest || questSessions.get(telegramId) !== activeQuest) {
    await ctx.reply("This quest is already finished.", buildBackKeyboard());
    return;
  }

  const questTemplate = getQuestTemplateByKey(activeQuest.quest_key);
  if (!questTemplate) {
    await deleteQuestSession(telegramId);
    await ctx.reply("The quest is corrupted and was reset.", buildBackKeyboard());
    return;
  }

  if (
    activeQuest.quest_key !== questKey ||
    activeQuest.stage !== stage ||
    activeQuest.current_token !== token
  ) {
    await ctx.answerCbQuery("This old choice is no longer valid.", { show_alert: false });
    return;
  }

  const stageConfig = questTemplate.stages[stage - 1];
  if (!stageConfig || actionIndex < 0 || actionIndex >= stageConfig.actions.length) {
    await ctx.answerCbQuery("Invalid choice.", { show_alert: false });
    return;
  }

  const successChance = QUEST_STAGE_SUCCESS_CHANCES[stage - 1] ?? 0;
  const isSuccess = chanceRoll(successChance);

  if (!isSuccess) {
    await deleteQuestSession(telegramId);
    const deathText = pickRandomEntry(questTemplate.deathTexts) || "Darkness takes you.";
    await sendPhotoWithCaption(ctx, QUEST_IMAGE_URL, `☠️ ${deathText}`, {
      reply_markup: buildBackKeyboard().reply_markup
    });
    return;
  }

  const isFinalStage = stage >= 3;
  if (isFinalStage) {
    await deleteQuestSession(telegramId);
    await addBattlePassXp(ctx, telegramId, QUEST_CLEAR_XP_REWARD);
    await sendPhotoWithCaption(
      ctx,
      QUEST_IMAGE_URL,
      `${questTemplate.finalText}\n\n✨ +${QUEST_CLEAR_XP_REWARD} XP`,
      { reply_markup: buildBackKeyboard().reply_markup }
    );
    return;
  }

  const nextStage = stage + 1;
  const nextToken = generateQuestToken();
  const updatedSession = await upsertQuestSession(telegramId, questTemplate.key, nextStage, nextToken);
  await sendQuestStage(ctx, updatedSession);
}

function getRequiredXpForNextLevel(level) {
  return BP_XP_PER_LEVEL[level - 1] || null;
}

function getLevelReward(level) {
  if (level === 25) {
    return {
      type: "free_wheel_spin",
      name: "1 Free Wheel Spin"
    };
  }

  if (CONTENT_REWARD_LEVELS.has(level)) {
    return {
      type: "content",
      name: CONTENT_REWARD_NAMES[level]
    };
  }

  return {
    type: "random_item"
  };
}

async function createPendingReward(telegramId, source, item, rarity, { db = pool, deduplicate = true } = {}) {
  if (deduplicate) await db.query(
    `
    DELETE FROM bp_pending_rewards
    WHERE telegram_id = $1
      AND source = $2
      AND slot = $3
      AND item_name = $4
      AND rarity = $5
      AND damage_bonus = $6
      AND hp_bonus = $7
      AND dodge_chance = $8
      AND crit_chance = $9
      AND lifesteal_percent = $10
      AND double_strike_chance = $11
      AND stun_chance = $12
    `,
    [
      telegramId,
      source,
      item.slot,
      item.itemName,
      rarity,
      item.damageBonus || 0,
      item.hpBonus || 0,
      item.dodgeChance || 0,
      item.critChance || 0,
      item.lifestealPercent || 0,
      item.doubleStrikeChance || 0,
      item.stunChance || 0
    ]
  );

  const result = await db.query(
    `
    INSERT INTO bp_pending_rewards (
      telegram_id, slot, item_name, rarity,
      source,
      damage_bonus, hp_bonus, dodge_chance, crit_chance,
      lifesteal_percent, double_strike_chance, stun_chance
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING id
    `,
    [
      telegramId,
      item.slot,
      item.itemName,
      rarity,
      source,
      item.damageBonus || 0,
      item.hpBonus || 0,
      item.dodgeChance || 0,
      item.critChance || 0,
      item.lifestealPercent || 0,
      item.doubleStrikeChance || 0,
      item.stunChance || 0
    ]
  );

  return result.rows[0].id;
}

async function getPendingRewardById(telegramId, rewardId) {
  const result = await pool.query(
    `
    SELECT *
    FROM bp_pending_rewards
    WHERE telegram_id = $1 AND id = $2
    `,
    [telegramId, rewardId]
  );

  return result.rows[0] || null;
}

async function getLatestPendingReward(telegramId) {
  const result = await pool.query(
    `
    SELECT *
    FROM bp_pending_rewards
    WHERE telegram_id = $1
    ORDER BY id ASC
    LIMIT 1
    `,
    [telegramId]
  );

  return result.rows[0] || null;
}

async function saveItemToEquipment(telegramId, item, db = pool) {
  await db.query(
    `
    INSERT INTO bp_equipment (
      telegram_id, slot, item_name, rarity,
      damage_bonus, hp_bonus, dodge_chance, crit_chance,
      lifesteal_percent, double_strike_chance, stun_chance,
      updated_at
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
    ON CONFLICT (telegram_id, slot)
    DO UPDATE SET
      item_name = EXCLUDED.item_name,
      rarity = EXCLUDED.rarity,
      damage_bonus = EXCLUDED.damage_bonus,
      hp_bonus = EXCLUDED.hp_bonus,
      dodge_chance = EXCLUDED.dodge_chance,
      crit_chance = EXCLUDED.crit_chance,
      lifesteal_percent = EXCLUDED.lifesteal_percent,
      double_strike_chance = EXCLUDED.double_strike_chance,
      stun_chance = EXCLUDED.stun_chance,
      updated_at = NOW()
    `,
    [
      telegramId,
      item.slot,
      item.item_name,
      item.rarity,
      item.damage_bonus,
      item.hp_bonus,
      item.dodge_chance,
      item.crit_chance,
      item.lifesteal_percent,
      item.double_strike_chance,
      item.stun_chance
    ]
  );
}

function rollRandomItemReward() {
  const rarityPick = weightedPick(LOOT_RARITY_WEIGHTS);
  const itemPool = ITEMS_BY_RARITY[rarityPick.rarity] || [];
  const rewardItem = itemPool[randomInt(0, itemPool.length - 1)];
  return { rarity: rarityPick.rarity, item: rewardItem };
}

async function handleLevelUpReward(ctx, level, persistedLoot) {
  const reward = getLevelReward(level);

  if (reward.type === "free_wheel_spin") {
    await ctx.reply("Congratulations! You received 1 FREE WHEEL spin.", buildBackKeyboard());
    return;
  }

  if (reward.type === "content") {
    await ctx.reply(
      `Congratulations! You reached level ${level}.
Your reward is: ${reward.name}.
Molly will send it to you in private messages on Fansly or OnlyFans.`,
      buildBackKeyboard()
    );
    return;
  }

  const { rarity, item, rewardId } = persistedLoot;

  await ctx.reply(
    `Congratulations! You reached level ${level}.
You received: ${formatItemDisplayName(item.itemName, rarity)}
${formatItemStats(item)}`,
    buildLootKeyboard(rewardId)
  );
}



function isAdminMilestone(level) {
  const {type}=getLevelReward(level);
  return type === "content" || type === "free_wheel_spin";
}

// The caller owns BEGIN/COMMIT/ROLLBACK and must verify the XP source before crediting.
async function creditXpTx(db, telegramId, gainedXp) {
  if (!Number.isSafeInteger(gainedXp) || gainedXp <= 0) throw new RangeError("XP must be a positive integer");
  let level, xp, leveledUpTo = [];
  const lootByLevel = new Map();
  await db.query(
    "INSERT INTO bp_battlepass (telegram_id, level, xp) VALUES ($1,1,0) ON CONFLICT (telegram_id) DO NOTHING",
    [telegramId]
  );
  const result = await db.query("SELECT level, xp FROM bp_battlepass WHERE telegram_id = $1 FOR UPDATE", [telegramId]);
  ({ level, xp } = result.rows[0]);
  let remaining = gainedXp;
  while (remaining > 0) {
    const required = getRequiredXpForNextLevel(level);
    if (!required) { xp += remaining; break; }
    const needed = required - xp;
    if (remaining < needed) { xp += remaining; break; }
    remaining -= needed;
    level++;
    xp = 0;
    leveledUpTo.push(level);
    if (getLevelReward(level).type === "random_item") {
      const { rarity, item } = rollRandomItemReward();
      const rewardId = await createPendingReward(telegramId, "battlepass", item, rarity, {db, deduplicate: false});
      lootByLevel.set(level, {rarity, item, rewardId});
    }
  }
  if (xp > 2147483647) throw new RangeError("XP exceeds database limit");
  await db.query("UPDATE bp_battlepass SET level = $2, xp = $3, updated_at = NOW() WHERE telegram_id = $1", [telegramId, level, xp]);
  const milestones=leveledUpTo.filter(isAdminMilestone);
  if(milestones.length) await db.query(
    "INSERT INTO bp_milestone_outbox (telegram_id,first_level,levels) VALUES ($1,$2,$3::INTEGER[]) ON CONFLICT (telegram_id,first_level) DO NOTHING",
    [telegramId,milestones[0],milestones]);
  return {level,xp,leveledUpTo,lootByLevel};
}

let drainingMilestones=false;
async function flushMilestoneOutbox() {
  if(!ADMIN_ID||drainingMilestones)return;
  drainingMilestones=true;
  try {
    // Never retry after an ambiguous send: a crash or timeout may have delivered the DM.
    await pool.query("UPDATE bp_milestone_outbox SET status='uncertain',error_code='interrupted' WHERE status='sending' AND started_at < NOW() - INTERVAL '5 minutes'");
    const admin=await pool.query("SELECT 1 FROM bp_users WHERE telegram_id=$1 AND lower(username)=$2",[ADMIN_ID,ADMIN_USERNAME]);
    if(!admin.rowCount)return;
    for(let i=0;i<10;i++) {
      // Claim and return atomically; the short SQL transaction ends before Telegram I/O.
      const claimed=await pool.query(`WITH target AS (
        SELECT id FROM bp_milestone_outbox WHERE status='pending' AND next_attempt_at <= NOW()
        ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE bp_milestone_outbox AS outbox SET status='sending',started_at=NOW(),error_code=NULL
      FROM target WHERE outbox.id=target.id RETURNING outbox.id,outbox.telegram_id,outbox.levels`);
      if(!claimed.rowCount)break;
      const job=claimed.rows[0];
      let label;
      try {
        const p=await pool.query("SELECT username FROM bp_users WHERE telegram_id=$1",[job.telegram_id]);
        const username=p.rows[0]?.username;
        label=username ? "@"+username.replace(/^@/,"") : "Telegram ID "+job.telegram_id;
      } catch(error) {
        await pool.query("UPDATE bp_milestone_outbox SET status='pending',next_attempt_at=NOW()+INTERVAL '1 minute' WHERE id=$1",[job.id]);
        throw error;
      }
      const rewards=job.levels.map(l=>"LV. "+l+" — "+getLevelReward(l).name);
      let sent;
      try {
        sent=await bot.telegram.sendMessage(ADMIN_ID,["🎁 Molly Pass — milestone rewards",label,...rewards].join("\n"));
      } catch(error) {
        const code=error.response?.error_code;
        if(code===429||code===403){
          const retry=Number(error.response?.parameters?.retry_after);
          const delay=code===403?600:Number.isFinite(retry)?Math.max(2,Math.min(86400,Math.ceil(retry)+1)):60;
          await pool.query("UPDATE bp_milestone_outbox SET status='pending',next_attempt_at=NOW()+($2::int*INTERVAL '1 second'),error_code=$3 WHERE id=$1",[job.id,delay,String(code)]);
          if(code===429||code===403)break;
        }else{
          const status=Number.isInteger(code)&&code>=400&&code<500?'failed':'uncertain';
          await pool.query("UPDATE bp_milestone_outbox SET status=$2,error_code=$3 WHERE id=$1",[job.id,status,String(code||"unknown")]);
          console.error("[ADMIN_NOTIFY] Outbox item "+job.id+" "+status);
        }
        continue;
      }
      await pool.query("UPDATE bp_milestone_outbox SET status='sent',sent_at=NOW(),telegram_message_id=$2,error_code=NULL WHERE id=$1",[job.id,sent.message_id]);
    }
  } finally { drainingMilestones=false; }
}

async function addBattlePassXp(ctx, telegramId, gainedXp, grant = null, battleId = null) {
  if (!Number.isSafeInteger(gainedXp) || gainedXp <= 0) throw new RangeError("XP must be a positive integer");
  const db = await pool.connect();
  let level, xp, leveledUpTo = [];
  let lootByLevel;
  try {
    await db.query("BEGIN");
    if (grant) {
      const inserted = await db.query(
        "INSERT INTO bp_admin_xp_grants (bot_id, update_id, admin_id, player_id, amount) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (bot_id, update_id) DO NOTHING RETURNING update_id",
        [grant.botId, grant.updateId, grant.adminId, telegramId, gainedXp]
      );
      if (!inserted.rowCount) {
        await db.query("COMMIT");
        return { duplicate: true };
      }
    }
    if(battleId!==null){
      const claimed=await db.query("DELETE FROM bp_battle_sessions WHERE telegram_id=$1 AND id=$2 RETURNING enemy_xp_reward",[telegramId,battleId]);
      if(!claimed.rowCount){await db.query("COMMIT");return {duplicate:true};}
      gainedXp=claimed.rows[0].enemy_xp_reward;
    }
    ({level,xp,leveledUpTo,lootByLevel}=await creditXpTx(db,telegramId,gainedXp));
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    db.release();
  }
  let rewardErrors = 0;
  if (grant && ctx && leveledUpTo.length) {
    try {
      await ctx.reply(`🎁 Molly Pass: Level ${level} reached. Open the game to check your credited XP and unlocked milestones.`);
    } catch (error) {
      rewardErrors++;
      console.error("[LEVEL_REWARD] Telegram notice failed:", error.code || error.name);
    }
  }
  for (const reachedLevel of ctx && !grant ? leveledUpTo : []) {
    try { await handleLevelUpReward(ctx, reachedLevel, lootByLevel.get(reachedLevel)); }
    catch (error) {
      rewardErrors++;
      console.error("[LEVEL_REWARD] Delivery failed for level", reachedLevel, error.code || error.name);
    }
  }
  void flushMilestoneOutbox().catch(error=>console.error("[ADMIN_NOTIFY] Outbox retry pending:",error.code||error.name));
  return { level, xp, leveledUpTo, rewardErrors };
}

async function processBattleVictory(ctx, battle) {
  const telegramId = ctx.from.id;

  const credited=await addBattlePassXp(ctx,telegramId,battle.enemy_xp_reward,null,battle.id);
  if(credited.duplicate)return;

  const shouldDropLoot = chanceRoll(LOOT_CHANCE_PERCENT);
  await ctx.reply(
    `You defeated ${battle.enemy_name} and earned ${battle.enemy_xp_reward} XP!`,
    shouldDropLoot ? undefined : buildBackKeyboard()
  );

  if (!shouldDropLoot) {
    return;
  }

  const rarityPick = weightedPick(LOOT_RARITY_WEIGHTS);
  const itemPool = ITEMS_BY_RARITY[rarityPick.rarity] || [];
  const lootItem = itemPool[randomInt(0, itemPool.length - 1)];

  const rewardId = await createPendingReward(telegramId, "mob", lootItem, rarityPick.rarity);

  await ctx.reply(
    `You found ${formatItemDisplayName(lootItem.itemName, rarityPick.rarity)}!\n${formatItemStats(lootItem)}`,
    buildLootKeyboard(rewardId)
  );
}

async function processAttack(ctx) {
  const telegramId = ctx.from.id;
  const battle = await getActiveBattleSession(telegramId);

  if (!battle) {
    await deleteBattleSession(telegramId);
    await ctx.reply("This battle is no longer active.", buildBackKeyboard());
    return;
  }

  const now = Date.now();
  const lastAttackAt = battle.last_attack_at ? new Date(battle.last_attack_at).getTime() : 0;
  if (lastAttackAt && now - lastAttackAt < 2000) {
    await ctx.reply("⏳ Wait 2 seconds before your next move.");
    return;
  }

  let enemyHp = battle.enemy_hp;
  let playerHp = battle.player_hp;

  let totalDamage = battle.player_damage;
  let firstCrit = false;
  if (chanceRoll(battle.crit_chance)) {
    totalDamage *= 2;
    firstCrit = true;
  }

  enemyHp -= totalDamage;

  let hitDetails = `You hit ${battle.enemy_name} and dealt ${totalDamage} damage!`;
  if (firstCrit) {
    hitDetails += " (Critical hit!)";
  }

  if (enemyHp > 0 && chanceRoll(battle.double_strike_chance)) {
    let secondDamage = battle.player_damage;
    let secondCrit = false;

    if (chanceRoll(battle.crit_chance)) {
      secondDamage *= 2;
      secondCrit = true;
    }

    enemyHp -= secondDamage;
    totalDamage += secondDamage;
    hitDetails += `\nSecond strike dealt ${secondDamage} damage${secondCrit ? " (Critical hit!)" : ""}!`;
  }

  if (battle.lifesteal_percent > 0) {
    const healed = Math.floor((totalDamage * battle.lifesteal_percent) / 100);
    if (healed > 0) {
      playerHp = Math.min(battle.player_max_hp, playerHp + healed);
      hitDetails += `\nYou restored ${healed} HP with lifesteal.`;
    }
  }

  const stunned = enemyHp > 0 && chanceRoll(battle.stun_chance);

  if (enemyHp <= 0) {
    await ctx.reply(
      `${hitDetails}\n\nEnemy HP: 0/${battle.enemy_max_hp}\nEnemy Damage: ${battle.enemy_damage}`
    );
    await processBattleVictory(ctx, battle);
    return;
  }

  await pool.query(
    `
    UPDATE bp_battle_sessions
    SET enemy_hp = $2,
        player_hp = $3,
        last_attack_at = NOW(),
        updated_at = NOW()
    WHERE telegram_id = $1
    `,
    [telegramId, enemyHp, playerHp]
  );

  await ctx.reply(
    `${hitDetails}\n\nEnemy HP: ${enemyHp}/${battle.enemy_max_hp}\nEnemy Damage: ${battle.enemy_damage}`
  );

  if (stunned) {
    await ctx.reply(
      `${battle.enemy_name} is stunned and skips the turn!\nYou have ${playerHp} HP left.`,
      buildBattleKeyboard()
    );
    return;
  }

  if (chanceRoll(battle.dodge_chance)) {
    await ctx.reply(
      `${battle.enemy_name} attacked you, but you dodged the hit!\nYou have ${playerHp} HP left.`,
      buildBattleKeyboard()
    );
    return;
  }

  playerHp -= battle.enemy_damage;

  if (playerHp <= 0) {
    await deleteBattleSession(telegramId);
    await ctx.reply(
      `${battle.enemy_name} defeated you, and you failed to earn any reward.`,
      buildBackKeyboard()
    );
    return;
  }

  await pool.query(
    `
    UPDATE bp_battle_sessions
    SET player_hp = $2,
        updated_at = NOW()
    WHERE telegram_id = $1
    `,
    [telegramId, playerHp]
  );

  await ctx.reply(
    `${battle.enemy_name} attacked you!\nYou received ${battle.enemy_damage} damage.\nYou have ${playerHp} HP left.`,
    buildBattleKeyboard()
  );
}

async function processRun(ctx) {
  const telegramId = ctx.from.id;
  const battle = await getActiveBattleSession(telegramId);

  if (!battle) {
    await deleteBattleSession(telegramId);
    await ctx.reply("This battle is no longer active.", buildBackKeyboard());
    return;
  }

  await deleteBattleSession(telegramId);
  await ctx.reply(`You escaped from ${battle.enemy_name}.`, buildBackKeyboard());
}

async function showInventory(ctx) {
  const telegramId = ctx.from.id;
  const username = ctx.from.username ? `@${ctx.from.username}` : "Player";

  const result = await pool.query(
    `
    SELECT slot, item_name, rarity, damage_bonus, hp_bonus, dodge_chance, crit_chance, lifesteal_percent, double_strike_chance, stun_chance
    FROM bp_equipment
    WHERE telegram_id = $1
    `,
    [telegramId]
  );

  const equipped = {
    weapon: null,
    helmet: null,
    armor: null,
    pet: null,
    spell: null
  };

  for (const row of result.rows) {
    equipped[row.slot] = row;
  }

  const lines = [`${username}'s Inventory`, ""];

  for (const slot of ["weapon", "helmet", "armor", "pet", "spell"]) {
    const slotMeta = SLOT_META[slot];
    const item = equipped[slot];
    if (!item) {
      lines.push(`${slotMeta.icon} ${slotMeta.title}: None`);
    } else {
      lines.push(`${slotMeta.icon} ${slotMeta.title}: ${formatItemDisplayName(item.item_name, item.rarity)} (${item.rarity}) - ${formatItemStats(item)}`);
    }
  }

  await sendPhotoWithCaption(ctx, INVENTORY_IMAGE_URL, lines.join("\n"), {
    reply_markup: buildBackKeyboard().reply_markup
  });
}

async function showBattlePass(ctx) {
  const telegramId = ctx.from.id;

  await ensureBattlePass(telegramId);

  const result = await pool.query(
    `
    SELECT level, xp
    FROM bp_battlepass
    WHERE telegram_id = $1
    `,
    [telegramId]
  );

  const row = result.rows[0] || { level: 1, xp: 0 };
  const requiredXp = getRequiredXpForNextLevel(row.level);
  const progressLine = requiredXp ? `${row.xp} / ${requiredXp}` : `${row.xp} / MAX`;

  await ctx.reply(
    `To level up your Battle Pass, defeat enemies in the game or buy Molly’s content on OnlyFans or Fansly to instantly receive a lot of EXP.

Level: ${row.level}
EXP: ${progressLine}`,
    buildBattlePassKeyboard()
  );
}

async function showBuyExp(ctx) {
  await ctx.reply(
    `You can buy any content from Molly on OnlyFans or Fansly and instantly receive EXP.
Rate: 1$ = 1000 EXP.`,
    buildBuyExpKeyboard()
  );
}

async function showOnlyFans(ctx) {
  await ctx.reply(
    `You can buy any content or simply tip any amount here:
https://onlyfans.com/playboymolly?utm_source=hoobe&utm_medium=social

You will receive the corresponding amount of EXP automatically.
Rate: 1$ = 1000 EXP.`,
    buildBuyExpPlatformBackKeyboard()
  );
}

async function showFansly(ctx) {
  await ctx.reply(
    `You can buy any content or simply tip any amount here:
https://fansly.com/lilmollypill/posts

You will receive the corresponding amount of EXP automatically.
Rate: 1$ = 1000 EXP.`,
    buildBuyExpPlatformBackKeyboard()
  );
}

async function showRewards(ctx) {
  const rewardsText = `Rewards for reaching new Battle Pass levels will be sent to you in private messages on OnlyFans or Fansly.

Reward list:

Level 1 — Random item
Level 2 — Sexy pic


Level 5 — Stockings pic

Level 10 — Bikini pic

Level 15 — Feet pic

Level 20 — Butt in panties pic

Level 25 — 1 Free Wheel Spin

Level 30 — Nude boobs

Level 35 — BJ pic

Level 40 — Bare butt

Level 45 — BJ video

Level 50 — Foot job video

Level 55 — Pussy pic

Level 60 — Pussy play video

Level 65 — Dildo ride video

Level 70 — Anal video

Level 80 — Custom video

Level 90 — Non-nude video call
Level 91 — Random item

Level 100 — Nude video call`;

  await sendPhotoWithCaption(ctx, REWARDS_IMAGE_URL, rewardsText, {
    reply_markup: buildBackKeyboard().reply_markup
  });
}

async function showRules(ctx) {
  await ctx.reply(
    "Game Rules\n\nFight enemies to gain EXP and increase your Battle Pass level.\nSome levels unlock real content rewards, while other levels grant random game items.\nYou can buy EXP via OnlyFans or Fansly.\nStronger gear makes battles easier, and rare items are harder to get.",
    buildBackKeyboard()
  );
}

async function processLootPickup(ctx, rewardId = null) {
  const telegramId = ctx.from.id;
  const hasActiveBattle = await getActiveBattleSession(telegramId);
  const reward = rewardId
    ? await getPendingRewardById(telegramId, rewardId)
    : await getLatestPendingReward(telegramId);

  if (!reward) {
    if (rewardId) {
      await ctx.reply("This reward is no longer available.", buildBackKeyboard());
    } else {
      await ctx.reply("There is no pending loot.", buildBackKeyboard());
    }
    return;
  }

  if (!await consumePendingLoot(telegramId, reward.id, "equip")) {
    return ctx.reply("This reward is no longer available.", buildBackKeyboard());
  }

  if (!hasActiveBattle) {
    await deleteBattleSession(telegramId);
  }

  await ctx.reply(
    `Congratulations! You picked up ${formatItemDisplayName(reward.item_name, reward.rarity)}!\nIt is now in your inventory.`,
    buildBackKeyboard()
  );
}

async function processLootDiscard(ctx, rewardId = null) {
  const telegramId = ctx.from.id;
  const hasActiveBattle = await getActiveBattleSession(telegramId);
  const reward = rewardId
    ? await getPendingRewardById(telegramId, rewardId)
    : await getLatestPendingReward(telegramId);

  if (!reward) {
    if (rewardId) {
      await ctx.reply("This reward is no longer available.", buildBackKeyboard());
    } else {
      await ctx.reply("There is no pending loot.", buildBackKeyboard());
    }
    return;
  }

  if (!await consumePendingLoot(telegramId, reward.id, "discard")) {
    return ctx.reply("This reward is no longer available.", buildBackKeyboard());
  }

  if (!hasActiveBattle) {
    await deleteBattleSession(telegramId);
  }

  await ctx.reply(`You discarded ${formatItemDisplayName(reward.item_name, reward.rarity)}.`, buildBackKeyboard());
}

async function findUserByUsername(rawUsername) {
  const normalized = normalizeUsername(rawUsername);
  if (!normalized) return null;

  const result = await pool.query(
    `
    SELECT telegram_id, username
    FROM bp_users
    WHERE username IS NOT NULL AND lower(username) = $1
    LIMIT 2
    `,
    [normalized]
  );

  return result.rows.length === 1 ? result.rows[0] : null;
}

const isNumericTelegramId = raw => /^[1-9]\d{0,15}$/.test(raw || "") && Number.isSafeInteger(Number(raw));
async function findGrantTarget(raw) {
  if (isNumericTelegramId(raw)) {
    const result = await pool.query("SELECT telegram_id, username FROM bp_users WHERE telegram_id = $1", [raw]);
    return result.rows[0] || null;
  }
  return /^@?[A-Za-z0-9_]{1,32}$/.test(raw || "") ? findUserByUsername(raw) : null;
}
function parseAdminCommandArgs(text) {
  return text.trim().split(/\s+/);
}


function validateMiniAppData(raw, now = Math.floor(Date.now() / 1000)) {
  if (typeof raw !== "string" || !raw || raw.length > 8192) return null;
  const params = new URLSearchParams(raw);
  const hash = params.get("hash");
  if (!/^[a-f0-9]{64}$/i.test(hash || "")) return null;
  const entries = [...params];
  if (new Set(entries.map(([key]) => key)).size !== entries.length) return null;
  const check = entries.filter(([key]) => key !== "hash")
    .sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, value]) => key + "=" + value).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(BOT_TOKEN).digest();
  const expected = createHmac("sha256", secret).update(check).digest();
  if (!timingSafeEqual(Buffer.from(hash, "hex"), expected)) return null;
  const auth = Number(params.get("auth_date"));
  if (!Number.isSafeInteger(auth) || now - auth > 86400 || auth - now > 60) return null;
  try {
    const user = JSON.parse(params.get("user") || "null");
    return user && Number.isSafeInteger(user.id) && user.id > 0 ? user : null;
  } catch { return null; }
}
app.get(["/miniapp","/miniapp/"], (_req, res) => {
  res.set("Cache-Control","no-cache");
  res.sendFile(path.join(__dirname,"miniapp","index.html"));
});
// The soundtrack is optional private deployment data, not part of this public repository.
app.get("/miniapp/soundtrack.mp3", (_req, res, next) => {
  const audio = process.env.MOLLYPASS_SOUNDTRACK_FILE;
  if (!audio || !path.isAbsolute(audio) || path.extname(audio).toLowerCase() !== ".mp3") return res.sendStatus(404);
  res.sendFile(audio, { maxAge: 3600000 }, error => {
    if (error && !res.headersSent) {
      if (error.status === 404 || error.code === "ENOENT") return res.sendStatus(404);
      return next(error);
    }
  });
});
async function readMiniAppProgress(telegramId, db = pool) {
  const result = await db.query(`
    SELECT COALESCE((SELECT level FROM bp_battlepass WHERE telegram_id = $1), 1) AS level,
           COALESCE((SELECT xp FROM bp_battlepass WHERE telegram_id = $1), 0) AS xp,
           COALESCE((SELECT json_agg(e) FROM (
             SELECT slot, item_name, rarity, damage_bonus, hp_bonus, dodge_chance, crit_chance,
               lifesteal_percent, double_strike_chance, stun_chance
             FROM bp_equipment WHERE telegram_id = $1
           ) e), '[]'::json) AS equipment,
           COALESCE((SELECT json_agg(p ORDER BY p.id) FROM (
             SELECT id, slot, item_name, rarity, damage_bonus, hp_bonus, dodge_chance, crit_chance,
               lifesteal_percent, double_strike_chance, stun_chance
             FROM bp_pending_rewards WHERE telegram_id = $1 AND source IN ('battlepass','miniapp')
           ) p), '[]'::json) AS loot
  `, [telegramId]);
  const row = result.rows[0];
  const milestones = [...CONTENT_REWARD_LEVELS].filter(level => level <= row.level).map(level => {
    const { type, name } = getLevelReward(level);
    return {level, type, name};
  });
  return {...row, requiredXP: getRequiredXpForNextLevel(row.level) || null, milestones};
}

app.get("/api/miniapp/progress", async (req, res, next) => {
  res.set("Cache-Control","private, no-store");
  const user = validateMiniAppData(req.get("X-Telegram-Init-Data"));
  if (!user) return res.status(401).json({ error: "Open the Mini App from Telegram." });
  try { res.json(await readMiniAppProgress(user.id)); } catch (error) { next(error); }
});

async function consumePendingLoot(telegramId, rewardId, action, battlePassOnly = false) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await db.query(
      "DELETE FROM bp_pending_rewards WHERE id = $1 AND telegram_id = $2 AND (NOT $3::boolean OR source IN ('battlepass','miniapp')) RETURNING *",
      [rewardId, telegramId, battlePassOnly]
    );
    const item = result.rows[0] || null;
    if (item && action === "equip") await saveItemToEquipment(telegramId, item, db);
    await db.query("COMMIT");
    return item;
  } catch (error) {
    await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally { db.release(); }
}

app.post("/api/miniapp/rewards/loot", express.json({limit:"2kb"}), async (req, res, next) => {
  res.set("Cache-Control","private, no-store");
  const user = validateMiniAppData(req.get("X-Telegram-Init-Data"));
  if (!user) return res.status(401).json({error:"Open the Mini App from Telegram."});
  const {id, action} = req.body || {};
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647 || !["equip","discard"].includes(action)) {
    return res.status(400).json({error:"Invalid reward action."});
  }
  try {
    const item = await consumePendingLoot(user.id, id, action, true);
    return res.json({...await readMiniAppProgress(user.id), applied:!!item});
  } catch (error) { next(error); }
});


const miniRunEngine = require("./miniapp-run");
const miniRunActions = new Set(["attack","block","dodge","resolve","next","choose","open","retreat","equip","discard","leave"]);
function mountMiniRunApi(app) {
  function authenticate(req,res) {
    res.set("Cache-Control","private, no-store");
    const user=validateMiniAppData(req.get("X-Telegram-Init-Data"));
    if(!user)res.status(401).json({error:"Open the game from Telegram."});
    return user;
  }
  function envelope(row, extra={}) {
    const last=row.result||{};
    return {runId:row.run_id, version:row.version, view:miniRunEngine.view(row.state), last, now:Date.now(),...extra};
  }
  app.post("/api/miniapp/run/start", express.json({limit:"1kb"}), async (req,res,next)=>{
    const user=authenticate(req,res);if(!user)return;
    let db;
    try {
      await ensureUser(user.id,user.username);
      db=await pool.connect();await db.query("BEGIN");
      // Unique row and conflict-do-nothing serialize first use for the same player.
      await db.query("INSERT INTO bp_mini_runs (telegram_id) VALUES ($1) ON CONFLICT DO NOTHING",[user.id]);
      let {rows:[row]}=await db.query("SELECT * FROM bp_mini_runs WHERE telegram_id=$1 FOR UPDATE",[user.id]);
      if(!row.state||row.result?.left||row.state.status==="retreated"){
        const stats=await getEquipmentStats(user.id,db);
        const run=miniRunEngine.createRun(stats);
        const runId=require("crypto").randomUUID();
        const query=await db.query("UPDATE bp_mini_runs SET run_id=$2,version=0,state=$3::jsonb,result='{}',updated_at=NOW() WHERE telegram_id=$1 RETURNING *",[user.id,runId,JSON.stringify(run)]);
        row=query.rows[0];
      }
      const progress=await readMiniAppProgress(user.id,db);
      await db.query("COMMIT");res.json(envelope(row,{progress}));
    }catch(error){if(db)await db.query("ROLLBACK").catch(()=>{});next(error);}
    finally{db?.release();}
  });
  app.post("/api/miniapp/run/action",express.json({limit:"1kb"}),async(req,res,next)=>{
    const user=authenticate(req,res);if(!user)return;
    const receivedAt=Date.now(),b=req.body||{};
    // Start the defense clock after reading the fight, not while waiting for it.
    // Defense input is still judged by when the server received it.
    const actionTime=()=>b.action==="attack"?Date.now():receivedAt;
    if(Object.keys(b).some(k=>!["runId","version","requestId","action","choice"].includes(k))||
      !miniRunActions.has(b.action)||!Number.isSafeInteger(b.version)||b.version<0||
      typeof b.runId!=="string"||typeof b.requestId!=="string"||!/^[a-f0-9-]{36}$/i.test(b.runId)||!/^(?:[a-f0-9-]{36}|[a-f0-9]{32})$/i.test(b.requestId))return res.status(400).json({error:"Invalid action."});
    if(b.action==="choose"&&(!Number.isInteger(b.choice)||b.choice<0||b.choice>2))return res.status(400).json({error:"Invalid choice."});
    if(["equip","discard"].includes(b.action)&&(!Number.isSafeInteger(b.choice)||b.choice<1||b.choice>2147483647))return res.status(400).json({error:"Invalid gear."});
    let db;
    try {

      // A non-rewarding input is an optimistic, version-checked state write.
      // A win or inventory change still uses the transaction below.
      let prepared=null;
      if(["attack","block","dodge","resolve","choose","open"].includes(b.action)){
        const {rows:[snapshot]}=await pool.query("SELECT * FROM bp_mini_runs WHERE telegram_id=$1",[user.id]);
        if(!snapshot?.state||snapshot.run_id!==b.runId)return res.status(409).json({error:"Run changed. Reconnect to continue."});
        const prev=snapshot.result||{};
        const progression=async()=>prev.xp||prev.loot?.length||prev.loss?{progress:await readMiniAppProgress(user.id)}:{};
        if(prev.requestId===b.requestId)return res.json(envelope(snapshot,{...await progression(),replayed:true}));
        if(snapshot.version!==b.version)return res.json(envelope(snapshot,{...await progression(),stale:true}));
        const run=JSON.parse(JSON.stringify(snapshot.state));
        let out;
        try{out=miniRunEngine.act(run,{action:b.action,choice:b.choice},actionTime());}
        catch(error){if(error instanceof RangeError)return res.json(envelope(snapshot,{actionRejected:true}));throw error;}
        if(!out.xp&&!out.loot&&!out.loss){
          const last={requestId:b.requestId,xp:0,levels:[],loot:[],loss:null};
          const change=await pool.query("UPDATE bp_mini_runs SET version=version+1,state=$4::jsonb,result=$5::jsonb,updated_at=NOW() WHERE telegram_id=$1 AND run_id=$2 AND version=$3 RETURNING *",
            [user.id,b.runId,b.version,JSON.stringify(out.run),JSON.stringify(last)]);
          if(change.rows[0])return res.json(envelope(change.rows[0]));
          // State changed concurrently. Re-read it under the normal lock.
        }else prepared={version:snapshot.version,out};
      }
      db=await pool.connect();await db.query("BEGIN");
      let {rows:[row]}=await db.query("SELECT * FROM bp_mini_runs WHERE telegram_id=$1 FOR UPDATE",[user.id]);
      if(!row?.state||row.run_id!==b.runId){await db.query("COMMIT");return res.status(409).json({error:"Run changed. Reconnect to continue."});}
      const reply=async(extra={})=>{const last=row.result||{};const changed=last.xp||last.loot?.length||last.loss||["equip","discard"].includes(b.action);const progress=changed?await readMiniAppProgress(user.id,db):undefined;await db.query("COMMIT");return res.json(envelope(row,{progress,...extra}));};
      if(row.result?.requestId===b.requestId)return await reply({replayed:true});
      if(row.version!==b.version)return await reply({stale:true});
      const tested=prepared?.version===row.version?prepared.out:null;
      const run=tested?.run||row.state;
      const last={requestId:b.requestId,xp:0,levels:[],loot:[],loss:null};
      const oldLoot=row.result?.loot||[];
      if(b.action==="leave"){
        if(!["dead","retreated"].includes(run.status)) {await db.query("COMMIT");return res.status(409).json({error:"Retreat before leaving."});}
        last.left=true;
      }else if(["equip","discard"].includes(b.action)){
        if(run.status!=="cleared"){await db.query("COMMIT");return res.status(409).json({error:"Finish the room first."});}
        const found=await db.query("DELETE FROM bp_pending_rewards WHERE id=$1 AND telegram_id=$2 AND source IN ('battlepass','miniapp') RETURNING *",[b.choice,user.id]);
        if(found.rows[0]&&b.action==="equip"){
          await saveItemToEquipment(user.id,found.rows[0],db);
          const oldHp=run.playerHp;
          const stats=await getEquipmentStats(user.id,db);
          run.stats=stats; run.playerHp=Math.min(oldHp,stats.hp);
        }
        last.loot=oldLoot.filter(id=>id!==b.choice);
      }else{
        let out;
        try {
          const stats=b.action==="next"?await getEquipmentStats(user.id,db):undefined;
          out=tested||miniRunEngine.act(run,{action:b.action,choice:b.choice},actionTime(),undefined,{stats});
        }
        catch(error){if(error instanceof RangeError)return await reply({actionRejected:true});throw error;}
        if(out.xp){
          const progress=await creditXpTx(db,user.id,out.xp);
          last.xp=out.xp;last.levels=progress.leveledUpTo;
          for(const loot of progress.lootByLevel.values())last.loot.push(loot.rewardId);
        }
        if(out.loot){
          const {rarity,item}=rollRandomItemReward();
          last.loot.push(await createPendingReward(user.id,"miniapp",item,rarity,{db,deduplicate:false}));
        }
        if(out.loss){
          const worn=await db.query("SELECT id,item_name FROM bp_equipment WHERE telegram_id=$1 FOR UPDATE",[user.id]);
          if(worn.rows.length){
            const lost=worn.rows[randomInt(0,worn.rows.length-1)];
            await db.query("DELETE FROM bp_equipment WHERE telegram_id=$1 AND id=$2",[user.id,lost.id]);last.loss=lost.item_name;
          }
        }
      }
      const q=await db.query("UPDATE bp_mini_runs SET version=version+1,state=$2::jsonb,result=$3::jsonb,updated_at=NOW() WHERE telegram_id=$1 RETURNING *",[user.id,JSON.stringify(run),JSON.stringify(last)]);
      row=q.rows[0];
      await reply();
      if(last.xp)void flushMilestoneOutbox().catch(e=>console.error("[MINI_XP_NOTIFY]",e.code||e.name));
    }catch(error){if(db)await db.query("ROLLBACK").catch(()=>{});next(error);}
    finally{db?.release();}
  });
}
mountMiniRunApi(app);

app.get("/health", (_req, res) => {
  res.status(200).send("ok");
});

app.post(WEBHOOK_PATH, express.json(), async (req, res, next) => {
  try {
    const provided = req.get("X-Telegram-Bot-Api-Secret-Token") || "";
    if (!FULL_WEBHOOK_URL || !/^[a-f0-9]{64}$/.test(provided) ||
        !timingSafeEqual(Buffer.from(provided), Buffer.from(WEBHOOK_SECRET))) {
      return res.status(403).send("Forbidden");
    }
    await bot.handleUpdate(req.body, res);
    if (!res.headersSent) {
      res.status(200).send("ok");
    }
  } catch (error) {
    next(error);
  }
});

app.get("/debug/webhook", (_req, res) => res.sendStatus(404));

bot.start(async (ctx) => {
  const telegramId = ctx.from.id;
  const username = ctx.from.username || null;

  console.log(`[BOT] /start from telegram_id=${telegramId} username=${username}`);

  try {
    await ensureUser(telegramId, username);
  } catch (error) {
    console.error("[DB] Failed to upsert user on /start:", error);
  }

  if (ctx.chat?.type !== "private") {
    return ctx.reply("Open a private chat with me to play Molly Pass.");
  }

  const launch = miniAppLaunchUrl();
  if (!launch) {
    return ctx.reply("Molly Pass isn't available right now. Try /start again later.");
  }

  return ctx.reply("Tap below to play Molly Pass.", Markup.inlineKeyboard([
    [Markup.button.webApp("🎮 Play Molly Pass", launch)]
  ]));
});

bot.command("myid", async (ctx) => {
  if (ctx.chat?.type !== "private") return;
  await ensureUser(ctx.from.id, ctx.from.username || null);
  await ctx.reply(String(ctx.from.id));
});

bot.command("ping", async (ctx) => {
  console.log("PING handler triggered");
  await ctx.reply("pong");
  console.log("PING reply sent");
});


bot.command("giveexp", async (ctx) => {
  if (!isAdmin(ctx)) return ctx.reply("This command is for the Molly Pass administrator only.");
  const [command, rawTarget, rawAmount, extra] = parseAdminCommandArgs(ctx.message.text);
  const amount = /^[1-9]\d{0,7}$/.test(rawAmount || "") ? Number(rawAmount) : 0;
  if (!command || !rawTarget || extra || !amount || amount > 10000000) {
    return ctx.reply("Usage: /giveexp @username 1000 (or use a numeric Telegram ID). Max 10000000 XP per command.");
  }
  const knownUser = await findGrantTarget(rawTarget);
  const numericId = isNumericTelegramId(rawTarget);
  const targetUser = knownUser || (numericId ? {telegram_id:rawTarget, username:null} : null);
  if (!targetUser) return ctx.reply("I cannot match that username safely. Ask them to start the bot or use their verified numeric Telegram ID.");
  const botId = ctx.botInfo?.id;
  const updateId = ctx.update?.update_id;
  if (!Number.isSafeInteger(botId) || !Number.isSafeInteger(updateId) || updateId <= 0) {
    return ctx.reply("Couldn't identify this update. No XP was recorded.");
  }
  const recipient = knownUser ? {
    from: { id: targetUser.telegram_id },
    reply: (message, options) => bot.telegram.sendMessage(targetUser.telegram_id, message, options)
  } : null;
  try {
    await ensureUser(ctx.from.id, ctx.from.username);
    const result = await addBattlePassXp(recipient, targetUser.telegram_id, amount, {botId, updateId, adminId:ctx.from.id});
    if (result.duplicate) return ctx.reply("This XP grant was already applied.");
    const player = targetUser.username ? "@"+targetUser.username : "ID "+targetUser.telegram_id;
    const next = getRequiredXpForNextLevel(result.level);
    const warning = result.rewardErrors ? "\nXP and rewards are saved, but a Telegram notification failed. Do not repeat the grant." : !knownUser ? "\nSaved before first login. They can see their credited XP and milestones when they open the Mini App." : "";
    return ctx.reply("Granted "+amount+" XP to "+player+". Level "+result.level+" · "+result.xp+" / "+(next || "MAX")+" XP."+warning);
  } catch (error) {
    if (error instanceof RangeError) return ctx.reply("This amount would exceed the XP limit. No XP was granted.");
    throw error;
  }
});

bot.command("checklvl", async (ctx) => {
  if (!isAdmin(ctx)) return ctx.reply("This command is for the Molly Pass administrator only.");
  const args = parseAdminCommandArgs(ctx.message.text);
  if (args.length !== 2) return ctx.reply("Usage: /checklvl @username (or use a numeric Telegram ID).");
  const targetUser = await findGrantTarget(args[1]);
  const targetId = targetUser?.telegram_id ?? (isNumericTelegramId(args[1]) ? args[1] : null);
  const notFound = () => ctx.reply("Player not found or username is ambiguous. Try their numeric Telegram ID.");
  if (!targetId) return notFound();
  const result = await pool.query("SELECT level, xp FROM bp_battlepass WHERE telegram_id=$1", [targetId]);
  if (!targetUser && !result.rows.length) return notFound();
  const row = result.rows[0] || { level: 1, xp: 0 };
  const player = targetUser?.username ? "@"+targetUser.username : "ID "+targetId;
  return ctx.reply(player+"\nLevel: "+row.level+"\nXP: "+row.xp+" / "+(getRequiredXpForNextLevel(row.level)||"MAX"));
});

bot.action("play", async (ctx) => {
  console.log(`[BOT] Button clicked: play by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  const telegramId = ctx.from.id;
  const activeQuest = await getActiveQuestSession(telegramId);

  if (activeQuest) {
    await sendQuestStage(ctx, activeQuest);
    return;
  }

  if (chanceRoll(QUEST_EVENT_CHANCE_PERCENT)) {
    await deleteBattleSession(telegramId);
    await startDungeonQuest(ctx);
    return;
  }

  await startBattle(ctx);
});

bot.action("inventory", async (ctx) => {
  console.log(`[BOT] Button clicked: inventory by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showInventory(ctx);
});

bot.action("battlepass", async (ctx) => {
  console.log(`[BOT] Button clicked: battlepass by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showBattlePass(ctx);
});


bot.action("buy_exp", async (ctx) => {
  console.log(`[BOT] Button clicked: buy_exp by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showBuyExp(ctx);
});

bot.action("buy_exp_onlyfans", async (ctx) => {
  console.log(`[BOT] Button clicked: buy_exp_onlyfans by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showOnlyFans(ctx);
});

bot.action("buy_exp_fansly", async (ctx) => {
  console.log(`[BOT] Button clicked: buy_exp_fansly by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showFansly(ctx);
});

bot.action("back_to_battlepass", async (ctx) => {
  console.log(`[BOT] Button clicked: back_to_battlepass by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showBattlePass(ctx);
});

bot.action("rewards", async (ctx) => {
  console.log(`[BOT] Button clicked: rewards by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await showRewards(ctx);
});

bot.action("rules", async (ctx) => {
  console.log(`[BOT] Button clicked: rules by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  await showRules(ctx);
});

bot.action("attack", async (ctx) => {
  console.log(`[BOT] Button clicked: attack by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await processAttack(ctx);
});

bot.action("run", async (ctx) => {
  console.log(`[BOT] Button clicked: run by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  await processRun(ctx);
});

bot.action(/^loot_pickup(?::(\d+))?$/, async (ctx) => {
  console.log(`[BOT] Button clicked: loot_pickup by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  const rewardId = ctx.match?.[1] ? Number(ctx.match[1]) : null;
  await processLootPickup(ctx, rewardId);
});

bot.action(/^loot_discard(?::(\d+))?$/, async (ctx) => {
  console.log(`[BOT] Button clicked: loot_discard by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  const rewardId = ctx.match?.[1] ? Number(ctx.match[1]) : null;
  await processLootDiscard(ctx, rewardId);
});

bot.action(/^quest:([a-z_]+):(\d):(\d):([a-z0-9]+)$/, async (ctx) => {
  console.log(`[BOT] Button clicked: quest choice by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  if (!(await requireUsernameForGameplay(ctx))) return;
  const questKey = ctx.match[1];
  const stage = Number(ctx.match[2]);
  const actionIndex = Number(ctx.match[3]);
  const token = ctx.match[4];
  await processDungeonQuestChoice(ctx, questKey, stage, actionIndex, token);
});

bot.action("back", async (ctx) => {
  console.log(`[BOT] Button clicked: back by telegram_id=${ctx.from?.id}`);
  await ctx.answerCbQuery();
  await openMainMenu(ctx);
});

bot.catch((err, ctx) => {
  console.error("[BOT] Unhandled error:", err);
  if (ctx && ctx.update) {
    console.error("[BOT] Failed update payload:", JSON.stringify(ctx.update));
  }
});

app.use((err, _req, res, _next) => {
  console.error("[EXPRESS] Unhandled error:", err);
  if (res.headersSent) {
    return;
  }
  res.status(500).json({ error: "Internal Server Error" });
});

let server;

async function setupBotMode() {
  if (RENDER_EXTERNAL_URL) {
    console.log("[BOT] RENDER_EXTERNAL_URL detected. Running in webhook mode.");

    const setResult = await bot.telegram.setWebhook(FULL_WEBHOOK_URL, { secret_token: WEBHOOK_SECRET });
    console.log("[BOT] setWebhook result:", setResult, "url=", FULL_WEBHOOK_URL);

    const webhookInfo = await bot.telegram.getWebhookInfo();
    console.log("[BOT] getWebhookInfo:", webhookInfo);

    const me = await bot.telegram.getMe();
    console.log("[BOT] getMe:", me);
  } else {
    console.log("[BOT] RENDER_EXTERNAL_URL is not set. Running in polling mode.");
    await bot.telegram.deleteWebhook({ drop_pending_updates: false });
    await bot.launch();
    console.log("[BOT] Polling started");
  }
}

async function initializeDatabaseWithRetry() {
  const baseDelayMs = 5000;
  const maxDelayMs = 30000;
  let attempt = 0;

  while (true) {
    attempt += 1;
    try {
      await testConnection();
      await initDb();
      await cleanupStaleTemporaryData();
      return;
    } catch (error) {
      const retryDelayMs = Math.min(baseDelayMs * attempt, maxDelayMs);
      console.error(`[DB] Initialization attempt ${attempt} failed. Retrying in ${retryDelayMs}ms...`, error);
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
    }
  }
}

async function start() {
  await initializeDatabaseWithRetry();

  await new Promise((resolve, reject) => {
    server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`[HTTP] Server is listening on port ${PORT}`);
      resolve();
    });
    server.once("error", reject);
  });
  startSelfPing();
  const pumpMilestones=()=>void flushMilestoneOutbox().catch(error=>console.error("[ADMIN_NOTIFY] Outbox retry pending:",error.code||error.name));
  pumpMilestones();
  setInterval(pumpMilestones,30_000).unref();
  setInterval(cleanupStaleQuestSessions, 15 * 60 * 1000);
  // Polling stays active indefinitely, so expose the Mini App before starting it.
  await setupBotMode();
}

let shuttingDown = false;

async function gracefulShutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;

  console.log(`[SHUTDOWN] Received ${signal}. Shutting down...`);

  try {
    bot.stop(signal);
  } catch (error) {
    console.error("[SHUTDOWN] Error while stopping bot:", error);
  }

  if (server) {
    await new Promise((resolve) => {
      server.close(() => {
        console.log("[SHUTDOWN] HTTP server closed");
        resolve();
      });
    });
  }

  try {
    await closeDb();
  } catch (error) {
    console.error("[SHUTDOWN] Error while closing DB pool:", error);
  }

  process.exit(0);
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

start().catch(async (error) => {
  console.error("[APP] Failed to start:", error);
  try {
    await closeDb();
  } catch (_err) {
    // no-op
  }
  process.exit(1);
});
