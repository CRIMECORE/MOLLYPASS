# MOLLYPASS Telegram Bot Skeleton

Минимальный каркас Telegram-бота на Node.js для деплоя на Render.

## Что внутри

- Node.js + Express
- Telegraf (Telegram Bot API)
- PostgreSQL через `pg`
- Webhook режим для Render
- Polling fallback для локальной разработки
- Инициализация БД на старте
- Базовая обработка ошибок
- Graceful shutdown

## Переменные окружения

Обязательные:

- `DATABASE_URL` — строка подключения к PostgreSQL

Опциональные:

- `PORT` — порт Express (на Render задается автоматически)
- `RENDER_EXTERNAL_URL` — если задан, бот работает в webhook-режиме
- `BOT_TOKEN` — можно переопределить токен из кода через env

## Запуск локально

1. Установить зависимости:

```bash
npm install
```

2. Задать переменные окружения:

```bash
export DATABASE_URL="postgres://user:password@localhost:5432/dbname"
# опционально
export BOT_TOKEN="your_bot_token"
```

3. Запустить:

```bash
npm start
```

Если `RENDER_EXTERNAL_URL` не задан, включится polling-режим.

## Деплой на Render

Проект включает `render.yaml`:

- `type: web`
- `runtime: node`
- `buildCommand: npm install`
- `startCommand: npm start`
- `healthCheckPath: /health`

Для продакшена на Render добавьте `DATABASE_URL` (и при необходимости `BOT_TOKEN`) в Environment.

## Endpoint

- `GET /health` → `ok`

## База данных

На старте вызывается `initDb()` и создаются таблицы (если отсутствуют):

- `users`
- `inventory`
- `battlepass`
- `player_stats`

## Текущее поведение бота

Команда `/start` отправляет:

- Текст: `Главное меню`
- Inline-кнопки:
  - `Играть` (`play`)
  - `Инвентарь` (`inventory`)
  - `Уровень батлпасса` (`battlepass`)
  - `Призы за уровни` (`rewards`)
  - `Правила` (`rules`)

На любой callback пока:

- `answerCbQuery()`
- ответ-заглушка: `Скоро будет доступно`
