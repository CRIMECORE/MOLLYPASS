const express = require("express");
const { Telegraf, Markup } = require("telegraf");
const { initDb, closeDb } = require("./db");

const token = process.env.BOT_TOKEN;

if (!token) {
  throw new Error("BOT_TOKEN is required. Set BOT_TOKEN in environment variables.");
}

const PORT = Number(process.env.PORT) || 3000;
const RENDER_EXTERNAL_URL = process.env.RENDER_EXTERNAL_URL;
const webhookPath = "/telegram/webhook";

const app = express();
const bot = new Telegraf(token);

app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).send("ok");
});

const mainMenuKeyboard = Markup.inlineKeyboard([
  [Markup.button.callback("Играть", "play")],
  [Markup.button.callback("Инвентарь", "inventory")],
  [Markup.button.callback("Уровень батлпасса", "battlepass")],
  [Markup.button.callback("Призы за уровни", "rewards")],
  [Markup.button.callback("Правила", "rules")],
]);

bot.start(async (ctx) => {
  console.log("/start received", {
    userId: ctx.from?.id,
    username: ctx.from?.username,
    chatId: ctx.chat?.id,
  });

  await ctx.reply("Главное меню", mainMenuKeyboard);
});

const stubCallbacks = ["play", "inventory", "battlepass", "rewards", "rules"];

for (const action of stubCallbacks) {
  bot.action(action, async (ctx) => {
    console.log("Callback button pressed", {
      action,
      userId: ctx.from?.id,
      username: ctx.from?.username,
      chatId: ctx.chat?.id,
    });

    await ctx.answerCbQuery();
    await ctx.reply("Скоро будет доступно");
  });
}

bot.catch((err, ctx) => {
  console.error("Telegraf error:", err);
  if (ctx) {
    ctx.reply("Произошла ошибка. Попробуйте позже.").catch(() => {});
  }
});

const telegramWebhookHandler = bot.webhookCallback();

app.post(webhookPath, (req, res, next) => {
  const update = req.body || {};
  const updateType =
    Object.keys(update).find((key) => key !== "update_id") || "unknown";

  console.log("Incoming webhook update", {
    updateId: update.update_id,
    updateType,
  });

  return telegramWebhookHandler(req, res, next);
});

app.all(webhookPath, (req, res) => {
  res.status(405).json({ error: "Method Not Allowed" });
});

app.use((err, req, res, next) => {
  console.error("Express error:", err);
  res.status(500).json({ error: "Internal Server Error" });
});

let server;
let shuttingDown = false;

async function start() {
  await initDb();
  console.log("Database initialized");

  server = app.listen(PORT, async () => {
    console.log(`Server is running on port ${PORT}`);

    if (RENDER_EXTERNAL_URL) {
      const webhookUrl = `${RENDER_EXTERNAL_URL}${webhookPath}`;
      await bot.telegram.setWebhook(webhookUrl);
      console.log("Webhook mode started", { webhookUrl });
    } else {
      await bot.telegram.deleteWebhook({ drop_pending_updates: true });
      await bot.launch();
      console.log("Polling mode enabled for local development");
    }
  });
}

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);

  try {
    if (!RENDER_EXTERNAL_URL) {
      await bot.stop(signal);
    }

    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => {
          if (err) {
            reject(err);
          } else {
            resolve();
          }
        });
      });
    }

    await closeDb();
    process.exit(0);
  } catch (error) {
    console.error("Shutdown error:", error);
    process.exit(1);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

start().catch((error) => {
  console.error("Application startup failed:", error);
  process.exit(1);
});
