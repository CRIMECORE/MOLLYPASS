# MOLLYPASS Telegram Bot

Telegram-бот на Node.js (Express + Telegraf) с PostgreSQL (`pg`), готовый к деплою через Render Blueprint.

## Деплой через Render Blueprint

1. Запушьте репозиторий с `render.yaml` в GitHub/GitLab.
2. В Render выберите **New + → Blueprint** и укажите репозиторий.
3. Render автоматически создаст:
   - web service `mollypass-bot`
   - PostgreSQL `mollypass-db`
4. После создания Blueprint добавьте вручную только секрет `BOT_TOKEN` в Environment web-сервиса.

> `DATABASE_URL` руками добавлять не нужно: он автоматически прокидывается из созданной PostgreSQL базы через Blueprint (`fromDatabase -> connectionString`).

## Что создаётся автоматически в `render.yaml`

- **Web service** (Node.js):
  - `buildCommand: npm install`
  - `startCommand: npm start`
  - `healthCheckPath: /health`
- **PostgreSQL** (`type: pserv`) с отдельным именем базы и пользователем.
- Безопасные переменные:
  - `BOT_TOKEN` хранится как секрет (`sync: false`), без токена в репозитории.

## Переменные окружения

Обязательные:

- `BOT_TOKEN` — токен Telegram-бота (добавляется вручную в Render).
- `DATABASE_URL` — строка подключения к PostgreSQL (автоматически задается в Render Blueprint).

Опциональные:

- `PORT` — порт приложения (на Render задается платформой).
- `RENDER_EXTERNAL_URL` — если задан, бот включает webhook-режим.

Если `BOT_TOKEN` или `DATABASE_URL` отсутствуют, приложение завершится с понятной ошибкой на старте.

## Локальный запуск

1. Установите зависимости:

```bash
npm install
```

2. Задайте переменные окружения:

```bash
export DATABASE_URL="postgres://user:password@localhost:5432/dbname"
export BOT_TOKEN="your_bot_token"
```

3. Запустите приложение:

```bash
npm start
```

Локально (без `RENDER_EXTERNAL_URL`) бот автоматически использует polling fallback.

## Проверка работоспособности

- `GET /health` → `ok`

## Инициализация базы

На старте вызывается `initDb()` и создаются таблицы (если их нет):

- `bp_users`
- `bp_inventory`
- `bp_battlepass`
- `bp_player_stats`
- `bp_game_state`
- `bp_loot`

Префикс таблиц задается через константу `DB_PREFIX = "bp_"` в `db.js`, чтобы безопасно работать в общей базе данных.
