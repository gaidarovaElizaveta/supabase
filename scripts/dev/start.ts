/**
 * deno task dev:start — весь локальный запуск одной командой.
 *
 *   1. Проверки: Docker запущен, есть supabase/functions/.env.local.
 *   2. Минимальный стек Supabase в Docker (deno task dev:stack:start): только Postgres и Kong.
 *   3. Туннель cloudflared → http://127.0.0.1:54321 (переиспользуется, если уже открыт).
 *   4. Webhook dev-бота → адрес туннеля (только если адрес изменился).
 *   5. Функции с hot reload (deno task dev:functions) — работают, пока не нажать Ctrl+C.
 *
 * Ctrl+C останавливает только функции. Стек и туннель остаются, поэтому повторный
 * dev:start быстрый и не меняет webhook. Остановить всё: deno task dev:stop.
 */
import { capture, fail, log, readEnvFile, run } from './lib.ts';
import { ensureTunnel } from './tunnel.ts';
import { ensureWebhook } from './webhook.ts';

log.step('Проверки');
if (!(await capture('docker', ['info', '--format', '{{.ServerVersion}}']))) {
  fail('Docker не отвечает', 'Запустите Docker Desktop и дождитесь статуса «Engine running»');
}
log.ok('Docker запущен');
if (!(await readEnvFile()).TELEGRAM_TOKEN) {
  fail('В supabase/functions/.env.local не задан TELEGRAM_TOKEN', 'Вставьте токен dev-бота от @BotFather');
}
log.ok('supabase/functions/.env.local на месте');

log.step('Стек Supabase в Docker (Postgres + Kong)');
// Если стек уже запущен, supabase start ничего не делает и сразу выходит.
if (!(await run('deno', ['task', '-q', 'dev:stack:start']))) {
  fail('Стек не поднялся', 'Посмотрите вывод выше; иногда помогает deno task dev:stop и повторный запуск');
}

log.step('Туннель');
const tunnelUrl = await ensureTunnel();

log.step('Webhook dev-бота');
await ensureWebhook(tunnelUrl);

log.step('Функции (hot reload, Ctrl+C — остановить)');
log.info('Напишите dev-боту в Telegram — запросы и логи появятся ниже.');
await run('deno', ['task', '-q', 'dev:functions']);
