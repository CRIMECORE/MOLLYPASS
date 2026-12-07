# Molly Pass: BotHost + existing Supabase

Status: BotHost-ready private preview. Do not announce it as an online RPG yet. Telegram chat gameplay and admin XP persist in PostgreSQL. The Mini App displays that stored XP and equipment; its animated battles and rewards are still a local preview. Never submit preview XP or loot to a real account.

## BotHost
- Create a **separate Telegram bot service** in the existing plan, named **MOLLYPASS**. Do not replace MOLLYGAMES or reuse its Telegram token.
- Repository `CRIMECORE/MOLLYPASS`, branch `bothost-mollypass`, Node.js 22, entry `server.js`.
- Enable HTTPS domain, port 3000. Polling is intentional; the app reads the BotHost domain to open `/miniapp`. Do not set `RENDER_EXTERNAL_URL` for this BotHost service. Set `MINI_APP_URL=https://<bot-domain>/miniapp` only if automatic hostname discovery is unavailable.
- Paste the **MOLLYPASS** token into BotHost's Bot Token field, never into Git. If changing hosting for the same Telegram bot, first verify and stop its previous poller so only one service owns the token. If using a new token, leave the old service untouched.

## Supabase
- Reuse the existing Molly Pass `public.bp_*` tables only. The service creates the additive `bp_admin_xp_grants` ledger if it does not exist. It does not drop or bulk-reset tables.
- Set `DATABASE_URL` to the project's Session Pooler connection on 5432, using the existing database password. URL-encode special characters in the password. Set the downloaded official Supabase certificate as `SUPABASE_SSL_CERT` (PEM or Base64 PEM). TLS verification stays enabled.
- Set `MOLLYPASS_ADMIN_ID` to @crazygamegirl’s numeric ID. She can get it using `/myid` in the new bot; the username must also match.

## Verify
1. `GET /health` returns `ok` after PostgreSQL initialization. Confirm the intended Supabase project and service in BotHost logs without printing secrets.
2. `/start` in the correct bot opens `/miniapp`; compare the Telegram XP and equipped items with the original bot account. Browser combat is demo-only.
3. Test `/checklvl` as @crazygamegirl and confirm another account cannot use it. Use an agreed test player for any real XP grant.

References: [BotHost Mini App](https://bothost.ru/docs/manual-mini-app), [domain and port](https://bothost.ru/docs/domains-and-ports), [Supabase Session Pooler and SSL](https://supabase.com/docs/guides/database/connecting-to-postgres).
