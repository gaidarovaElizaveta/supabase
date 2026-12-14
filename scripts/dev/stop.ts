/**
 * deno task dev:stop — остановить туннель и контейнеры стека.
 *
 * Webhook dev-бота не удаляем: при следующем dev:start туннель получит новый адрес,
 * и webhook перерегистрируется сам. Основной бот здесь не участвует вообще.
 */
import { log, run } from './lib.ts';
import { stopTunnel } from './tunnel.ts';

log.step('Туннель');
await stopTunnel();

log.step('Стек Supabase');
await run('deno', ['task', '-q', 'dev:stack:stop']);
