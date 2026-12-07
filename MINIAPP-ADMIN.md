# Molly Pass: Telegram XP setup

This branch is staged, not deployed. It keeps the legacy Telegram game and database and adds a Mini App entry point and a read-only server XP panel. Use only the MOLLYPASS bot and PostgreSQL database, not the separate MOLLYGAMES deployment.

## Configuration

- `BOT_TOKEN`: the existing MOLLYPASS bot token, as a server secret.
- `DATABASE_URL`: the existing MOLLYPASS PostgreSQL connection, as a server secret.
- `MOLLYPASS_ADMIN_ID`: the verified numeric Telegram ID of **@crazygamegirl**. Obtain it by having that account DM the Molly Pass bot `/myid`. The ID and current username must both match, and commands only work in the bot's private chat. Leaving the ID unset disables the admin commands.
- `MINI_APP_URL`: optional HTTPS URL serving this branch's `/miniapp` on the same origin as the API. On Render the default is `RENDER_EXTERNAL_URL + /miniapp`. Do not run two services using the same bot token.

Deploy this branch only after reviewing the existing service, taking a database backup, and checking the correct bot token/database. Bot startup creates the additional `bp_admin_xp_grants` table without replacing the existing player tables. Keep server secrets out of Git.

## Telegram commands

- `/myid`: show your own Telegram ID; private chat.
- `/giveexp @username 1000`: add 1,000 XP to a registered player. Numeric player IDs are accepted.
- `/checklvl @username`: inspect a registered player's saved level and XP.
- `/start`: register and show the original menu; displays the Mini App button when an HTTPS URL is available.

The admin grant and XP update are committed together. A replay of the same Telegram update does not grant XP twice. The bot reports the new XP and warns separately if a reward notice fails. To retry after a notice failure, check the player's stored XP before issuing another grant.

## Scope

The hosted Mini App verifies Telegram's signed init data and shows a read-only account XP balance. The browser combat, inventory and loot still run in local demo state; they are **not** merged into Telegram progression and cannot submit XP to the server. Do not connect automatic tips, cross-device combat saves, or real reward delivery to demo state. Telegram-native XP grants continue to use the original level thresholds. Existing milestone notifications are best-effort; there is no new durable reward delivery queue in this branch.
