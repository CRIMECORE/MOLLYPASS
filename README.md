# MOLLYPASS Telegram Bot (Render + PostgreSQL)

Минимальный каркас RPG / Battle Pass Telegram-бота на Node.js.

## Стек

- Node.js
- Express
- Telegraf
- PostgreSQL (`pg`)

## Что уже реализовано

- Express-сервер для Render
- Health endpoint: `GET /health` → `ok`
- Telegram webhook endpoint: `POST /telegram/webhook`
- Автопереключение режимов:
  - webhook (если задан `RENDER_EXTERNAL_URL`)
  - polling (если `RENDER_EXTERNAL_URL` не задан)
- Подключение к PostgreSQL через `DATABASE_URL`
- Инициализация таблиц `bp_*` через `CREATE TABLE IF NOT EXISTS`
- Команда `/start` с главным меню и inline-кнопками
- Заглушки на кнопки (`Скоро будет доступно`)
- Диагностическая команда `/ping`
- Debug endpoint: `GET /debug/webhook`
- Обработка ошибок (`bot.catch`, Express error middleware)
- Graceful shutdown (остановка бота, HTTP-сервера и закрытие пула БД)

## Файлы

- `server.js` — основной сервер и логика бота
- `db.js` — подключение к PostgreSQL и `initDb()`
- `render.yaml` — конфигурация Render
- `package.json` — зависимости и скрипты

## Переменные окружения

Обязательные:

- `DATABASE_URL` — строка подключения PostgreSQL

Рекомендуемые:

- `BOT_TOKEN` — токен Telegram-бота
- `PORT` — порт (на Render задается автоматически)
- `RENDER_EXTERNAL_URL` — внешний URL Render-сервиса

> В коде также есть строка:
>
> `const BOT_TOKEN = process.env.BOT_TOKEN || "АПИ ТОКЕН СЮДА";`
>
> Можно либо задать `BOT_TOKEN` в окружении, либо заменить фразу `АПИ ТОКЕН СЮДА` в коде на реальный токен.

## Локальный запуск

```bash
npm install
export DATABASE_URL="postgres://user:password@localhost:5432/dbname"
# опционально:
export BOT_TOKEN="123456:ABC..."
npm start
```

Если `RENDER_EXTERNAL_URL` не задан, бот стартует в polling-режиме.

## Deploy на Render

1. Подключите репозиторий в Render.
2. Убедитесь, что Render использует `render.yaml`.
3. В Environment задайте:
   - `DATABASE_URL`
   - `BOT_TOKEN`
4. После старта сервиса проверьте:
   - `GET /health`
   - `GET /debug/webhook`

## SQL-таблицы

Создаются автоматически на старте (или вручную через `supabase/schema_mollypass.sql`):

- `bp_users`
- `bp_inventory`
- `bp_battlepass`
- `bp_player_stats`
- `bp_equipment`
- `bp_battle_sessions`
- `bp_loot_pending`
- `bp_pending_rewards`

## Переключение с Render PostgreSQL на Supabase PostgreSQL

1. В Supabase откройте **SQL Editor** и выполните `supabase/schema_mollypass.sql`.
2. В Render обновите `DATABASE_URL` на Supabase **Session Pooler** строку подключения (порт `5432`, не direct connection).
3. Перезапустите сервис на Render.
4. Проверьте `GET /health` и `GET /debug/webhook`.

> Бот использует только `DATABASE_URL` для подключения к PostgreSQL.
