/**
 * Edge Functions: разбор HTTP-запроса (telegram-webhook, set-webhook, health)
 * и регистрация webhook. Обработчики — обычные функции Request → Response, сеть не нужна.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidSecret, withConfig } from '../functions/_shared/http.ts';
import { createTelegramWebhookHandler, SECRET_HEADER } from '../functions/_shared/telegramWebhook.ts';
import { createSetWebhookHandler } from '../functions/_shared/setWebhook.ts';
import { health } from '../functions/_shared/health.ts';
import { registerWebhook } from '../src/presentation/telegram/webhookSetup.ts';
import { BOT_COMMANDS } from '../src/presentation/telegram/commandController.ts';

const silent = { info() {}, warn() {}, error() {} };
const SECRET = 'test_secret_'.padEnd(48, 'x');
const URL_ = 'https://abc.supabase.co/functions/v1/telegram-webhook';

test('isValidSecret: постоянное время, разные длины, пусто', async () => {
  assert.ok(await isValidSecret('abc', 'abc'));
  assert.ok(!(await isValidSecret('abd', 'abc')));
  assert.ok(!(await isValidSecret('abcd', 'abc')));
  assert.ok(!(await isValidSecret(null, 'abc')));
  assert.ok(!(await isValidSecret('', 'abc')));
});

// ── telegram-webhook ─────────────────────────────────────────────────

function webhook() {
  const handled: number[] = [];
  const handler = createTelegramWebhookHandler({
    secret: SECRET,
    handleUpdate: async (u) => void handled.push(u.update_id),
    logger: silent,
    maxBodyBytes: 1024,
  });
  const post = ({ secret = SECRET as string | null, body = '{"update_id":1}', type = 'application/json' } = {}) =>
    handler(new Request(URL_, {
      method: 'POST',
      headers: { 'content-type': type, ...(secret != null && { [SECRET_HEADER]: secret }) },
      body,
    }));
  return { handler, handled, post };
}

test('telegram-webhook: корректный запрос Telegram → общий код, повтор отбрасывается', async () => {
  const { handled, post } = webhook();
  const res = await post();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await post()).status, 200);
  assert.deepEqual(handled, [1]);
});

test('telegram-webhook: без заголовка X-Telegram-Bot-Api-Secret-Token или с чужим — 401', async () => {
  const { handled, post } = webhook();
  assert.equal((await post({ secret: null })).status, 401);
  assert.equal((await post({ secret: 'wrong' })).status, 401);
  assert.deepEqual(handled, []);
});

test('telegram-webhook: мусор, большое тело, не тот тип или метод', async () => {
  const { handler, post } = webhook();
  assert.equal((await post({ body: 'not json' })).status, 400);
  assert.equal((await post({ body: '{"x":1}' })).status, 400);
  assert.equal((await post({ type: 'text/plain' })).status, 415);
  assert.equal((await post({ body: JSON.stringify({ update_id: 2, pad: 'x'.repeat(2048) }) })).status, 413);
  assert.equal((await handler(new Request(URL_))).status, 405);
});

test('telegram-webhook: ошибка обработки — всё равно 200, чтобы Telegram не повторял', async () => {
  const handler = createTelegramWebhookHandler({
    secret: SECRET,
    handleUpdate: async () => { throw new Error('boom'); },
    logger: silent,
    maxBodyBytes: 1024,
  });
  const res = await handler(new Request(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [SECRET_HEADER]: SECRET },
    body: '{"update_id":5}',
  }));
  assert.equal(res.status, 200);
});

// ── set-webhook ──────────────────────────────────────────────────────

function setWebhook(register = async (url: string) => ({ url, previousUrl: '', changed: true })) {
  const calls: string[] = [];
  const handler = createSetWebhookHandler({
    secret: SECRET,
    url: () => URL_,
    register: async (url) => (calls.push(url), register(url)),
    logger: silent,
  });
  const call = (auth: string | null = `Bearer ${SECRET}`, method = 'POST') =>
    handler(new Request('https://abc.supabase.co/functions/v1/set-webhook', {
      method,
      headers: auth ? { authorization: auth } : {},
    }));
  return { calls, call };
}

test('set-webhook: регистрирует адрес telegram-webhook и отвечает JSON без секретов', async () => {
  const { calls, call } = setWebhook();
  const res = await call();
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body, { ok: true, url: URL_, previous_url: '', changed: true });
  assert.ok(!JSON.stringify(body).includes(SECRET));
  assert.deepEqual(calls, [URL_]);
});

test('set-webhook: без Authorization, с чужим секретом или GET — webhook не трогаем', async () => {
  const { calls, call } = setWebhook();
  assert.equal((await call(null)).status, 401);
  assert.equal((await call('Bearer wrong')).status, 401);
  assert.equal((await call(SECRET)).status, 401); // без «Bearer »
  assert.equal((await call(`Bearer ${SECRET}`, 'GET')).status, 405);
  assert.deepEqual(calls, []);
});

test('set-webhook: Telegram отказал — 502', async () => {
  const { call } = setWebhook(async () => { throw new Error('Telegram setWebhook: bad webhook'); });
  const res = await call();
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { ok: false, error: 'telegram_error' });
});

test('registerWebhook: тот же адрес и секрет, без сброса обновлений, меню команд; повтор безопасен', async () => {
  const calls: unknown[] = [];
  let current = 'https://zero1-bot.onrender.com/telegram/webhook';
  const telegram = {
    getWebhookInfo: async () => ({ url: current }),
    setWebhook: async (p: { url: string }) => { calls.push(['setWebhook', p]); current = p.url; },
    setMyCommands: async (c: unknown) => void calls.push(['setMyCommands', c]),
  };

  const first = await registerWebhook({ telegram, url: URL_, secret: 's'.repeat(43) });
  assert.deepEqual(first, { url: URL_, previousUrl: 'https://zero1-bot.onrender.com/telegram/webhook', changed: true });
  assert.deepEqual(calls[0], ['setWebhook', {
    url: URL_,
    secret_token: 's'.repeat(43),
    allowed_updates: ['message'],
    max_connections: 10,
    drop_pending_updates: false,
  }]);
  assert.deepEqual(calls[1], ['setMyCommands', BOT_COMMANDS]);

  const second = await registerWebhook({ telegram, url: URL_, secret: 's'.repeat(43) });
  assert.deepEqual(second, { url: URL_, previousUrl: URL_, changed: false });
  assert.deepEqual(calls[2], calls[0], 'повторный вызов отправляет то же самое');

  await assert.rejects(registerWebhook({ telegram, url: 'http://x.test/w', secret: 'x' }), /только https/);
});

// ── health ───────────────────────────────────────────────────────────

test('health: 200 {"status":"ok"} без конфигурации и внешних вызовов', async () => {
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('health не должен ходить в сеть'); };
  try {
    const res = health(new Request('https://abc.supabase.co/functions/v1/health'));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
    assert.equal(health(new Request('https://x.test/health', { method: 'POST' })).status, 405);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ── конфигурация в функции ──────────────────────────────────────────

test('withConfig: без обязательной переменной — одна строка в лог без значений и 500', async () => {
  const lines: string[] = [];
  const realError = console.error;
  console.error = (line: string) => void lines.push(line);
  try {
    const handler = withConfig({ TELEGRAM_TOKEN: '123:secret-token-value' }, () => () => new Response('built'));
    const res = await handler(new Request('https://x.test'));
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'configuration' });
    assert.equal(lines.length, 1);
    assert.match(lines[0], /✖ Ошибка конфигурации: Не заданы переменные окружения: WEATHER_API_KEY, WEBHOOK_SECRET/);
    assert.doesNotMatch(lines[0], /secret-token-value/);
  } finally {
    console.error = realError;
  }
});
