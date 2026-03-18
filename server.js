const express = require("express");
const { Telegraf, Markup } = require("telegraf");
const { initDb, testConnection, closeDb, pool } = require("./db");

const BOT_TOKEN = process.env.BOT_TOKEN || "АПИ ТОКЕН СЮДА";
const PORT = Number(process.env.PORT) || 3000;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const WEBHOOK_PATH = "/telegram/webhook";
const FULL_WEBHOOK_URL = RENDER_EXTERNAL_URL
  ? `${RENDER_EXTERNAL_URL.replace(/\/$/, "")}${WEBHOOK_PATH}`
  : null;

if (!BOT_TOKEN || BOT_TOKEN === "АПИ ТОКЕН СЮДА") {
  console.warn("[BOT] BOT_TOKEN is not set. Replace \"АПИ ТОКЕН СЮДА\" with your real token or set BOT_TOKEN env variable.");
}

const bot = new Telegraf(BOT_TOKEN);
const app = express();

const MENU_TEXT = "Welcome to Molly BattlePass";

const MENU_ITEMS = [
  { text: "🎮 Play", action: "play", placeholder: "Battle system coming soon" },
  { text: "🎒 Inventory", action: "inventory", placeholder: "Inventory system coming soon" },
  { text: "⭐ Battle Pass Level", action: "battlepass", placeholder: "Battle pass system coming soon" },
  { text: "🎁 Rewards", action: "rewards", placeholder: "Rewards system coming soon" },
  { text: "📜 Rules", action: "rules", placeholder: "Rules will be added soon" }
];

function buildMainMenuKeyboard() {
  return Markup.inlineKeyboard(
    MENU_ITEMS.map((item) => [Markup.button.callback(item.text, item.action)])
  );
}

async function openMainMenu(ctx) {
  console.log("Main menu opened");
  await ctx.reply(MENU_TEXT, buildMainMenuKeyboard());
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

app.get("/health", (_req, res) => {
  res.status(200).send("ok");
});

app.post(WEBHOOK_PATH, express.json(), async (req, res, next) => {
  try {
    console.log("[WEBHOOK] Incoming update:", JSON.stringify(req.body));
    await bot.handleUpdate(req.body, res);
    if (!res.headersSent) {
      res.status(200).send("ok");
    }
  } catch (error) {
    next(error);
  }
});

app.get("/debug/webhook", async (_req, res, next) => {
  try {
    const webhookInfo = await bot.telegram.getWebhookInfo();
    const me = await bot.telegram.getMe();

    res.json({
      render_external_url: RENDER_EXTERNAL_URL || null,
      webhook_path: WEBHOOK_PATH,
      full_webhook_url: FULL_WEBHOOK_URL,
      webhook_info: webhookInfo,
      me
    });
  } catch (error) {
    next(error);
  }
});

bot.use(async (ctx, next) => {
  console.log("[BOT] Update received:", JSON.stringify(ctx.update));
  await next();
});

bot.start(async (ctx) => {
  const telegramId = ctx.from.id;
  const username = ctx.from.username || null;

  console.log(`[BOT] /start from telegram_id=${telegramId} username=${username}`);

  try {
    await pool.query(
      `
      INSERT INTO bp_users (telegram_id, username)
      VALUES ($1, $2)
      ON CONFLICT (telegram_id)
      DO UPDATE SET username = EXCLUDED.username, updated_at = NOW()
      `,
      [telegramId, username]
    );
  } catch (error) {
    console.error("[DB] Failed to upsert user on /start:", error);
  }

  await openMainMenu(ctx);
});

bot.command("ping", async (ctx) => {
  console.log("PING handler triggered");
  await ctx.reply("pong");
  console.log("PING reply sent");
});

for (const item of MENU_ITEMS) {
  bot.action(item.action, async (ctx) => {
    console.log(`[BOT] Button clicked: ${item.action} by telegram_id=${ctx.from?.id}`);
    await ctx.answerCbQuery();
    await ctx.reply(item.placeholder);
  });
}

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

    const deleteResult = await bot.telegram.deleteWebhook({ drop_pending_updates: true });
    console.log("[BOT] deleteWebhook result:", deleteResult);

    const setResult = await bot.telegram.setWebhook(FULL_WEBHOOK_URL);
    console.log("[BOT] setWebhook result:", setResult, "url=", FULL_WEBHOOK_URL);

    const webhookInfo = await bot.telegram.getWebhookInfo();
    console.log("[BOT] getWebhookInfo:", webhookInfo);

    const me = await bot.telegram.getMe();
    console.log("[BOT] getMe:", me);
  } else {
    console.log("[BOT] RENDER_EXTERNAL_URL is not set. Running in polling mode.");
    await bot.telegram.deleteWebhook({ drop_pending_updates: true });
    await bot.launch();
    console.log("[BOT] Polling started");
  }
}

async function start() {
  await testConnection();
  await initDb();

  await setupBotMode();
  startSelfPing();

  server = app.listen(PORT, () => {
    console.log(`[HTTP] Server is listening on port ${PORT}`);
  });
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
