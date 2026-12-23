/**
 * Функция messages по слоям:
 *   adapters/messageSupabaseClient — запросы через supabase-js (клиент подменён подделкой query builder);
 *   application/saveMessage, listMessages — правила (UC-7, UC-8);
 *   functions/_shared/messages   — только HTTP (юзкейсы подменены).
 * База не нужна.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMessageSupabaseClient, type MessagesDbClient } from '../src/adapters/messageSupabaseClient.ts';
import { createSaveMessage, type MessageWriter } from '../src/application/saveMessage.ts';
import { createListMessages } from '../src/application/listMessages.ts';
import { createMessageService, type MessageService } from '../src/messageService.ts';
import { createMessagesHandler } from '../functions/_shared/messages.ts';
import { AppError, ErrorCode, ExternalServiceError, ValidationError } from '../src/shared/errors.ts';
import type { ChatMessage, StoredChatMessage } from '../src/shared/models.ts';

const silent = { info() {}, warn() {}, error() {} };
const SECRET = 'test_secret_'.padEnd(48, 'x');
const URL_ = 'https://abc.supabase.co/functions/v1/messages';
const AUTH = { authorization: `Bearer ${SECRET}` };
const SENT_AT = new Date('2025-12-21T06:53:20.000Z');

const MESSAGE: ChatMessage = {
  chatId: -1001234567890, messageId: 42, username: 'ivan', firstName: 'Иван', lastName: 'Петров',
  text: 'Привет!', sentAt: SENT_AT,
};

/** Ловит ValidationError с полем field. */
async function rejectsField(promise: Promise<unknown>, field: string) {
  await assert.rejects(promise, (err) => err instanceof ValidationError && err.data.field === field);
}

// ── adapters: messageSupabaseClient ──────────────────────────────────

/**
 * Подделка клиента supabase-js: запоминает цепочку вызовов (.from().select().eq()…)
 * и на await отдаёт заранее заданный { data, error } — как настоящий query builder.
 */
function fakeSupabase(result: { data?: unknown; error?: { message: string } | null; throws?: Error }) {
  const calls: [string, unknown[]][] = [];
  const builder: any = new Proxy({}, {
    get(_target, prop) {
      if (prop === 'then') {
        return (resolve: (v: unknown) => void, reject: (e: unknown) => void) =>
          (result.throws ? Promise.reject(result.throws) : Promise.resolve({ data: result.data ?? null, error: result.error ?? null }))
            .then(resolve, reject);
      }
      return (...args: unknown[]) => (calls.push([String(prop), args]), builder);
    },
  });
  const client = { from: (table: string) => (calls.push(['from', [table]]), builder) } as unknown as MessagesDbClient;
  return { client, calls, result };
}

const callNames = (calls: [string, unknown[]][]) => calls.map(([name]) => name);
const argsOf = (calls: [string, unknown[]][], name: string) => calls.filter(([n]) => n === name).map(([, a]) => a);

test('adapter.create: upsert с ignoreDuplicates (= on conflict do nothing), [] — дубль', async () => {
  const fake = fakeSupabase({ data: [{ message_id: 42 }] });
  const repo = createMessageSupabaseClient({ client: fake.client, timeoutMs: 1000 });

  assert.equal(await repo.create(MESSAGE), true);
  assert.deepEqual(callNames(fake.calls), ['from', 'upsert', 'select', 'abortSignal']);
  assert.deepEqual(argsOf(fake.calls, 'from'), [['telegram_messages']]);
  const [[row, options]] = argsOf(fake.calls, 'upsert');
  assert.deepEqual(row, {
    chat_id: -1001234567890, message_id: 42, username: 'ivan', first_name: 'Иван', last_name: 'Петров',
    text: 'Привет!', sent_at: '2025-12-21T06:53:20.000Z',
  });
  assert.deepEqual(options, { onConflict: 'chat_id,message_id', ignoreDuplicates: true });

  fake.result.data = [];
  assert.equal(await repo.create(MESSAGE), false);
});

test('adapter.latest: фильтр по чату, новые сначала, limit; строки → модель', async () => {
  const fake = fakeSupabase({
    data: [{
      chat_id: -1001234567890, message_id: 42, username: null, first_name: 'Иван', last_name: null, text: 'hi',
      sent_at: '2026-01-01T00:00:00+00:00', created_at: '2026-01-01T00:00:01+00:00',
    }],
  });
  const [m] = await createMessageSupabaseClient({ client: fake.client, timeoutMs: 1000 }).latest(-1001234567890, 10);
  assert.deepEqual(argsOf(fake.calls, 'eq'), [['chat_id', -1001234567890]]);
  assert.deepEqual(argsOf(fake.calls, 'order'), [['sent_at', { ascending: false }], ['message_id', { ascending: false }]]);
  assert.deepEqual(argsOf(fake.calls, 'limit'), [[10]]);
  assert.equal(m.chatId, -1001234567890);
  assert.equal(m.username, null);
  assert.equal(m.createdAt.toISOString(), '2026-01-01T00:00:01.000Z');
});

test('adapter: { error } от SDK и сбой сети → ExternalServiceError(DATABASE_UNAVAILABLE)', async () => {
  const isUnavailable = (err: unknown) => err instanceof ExternalServiceError && err.code === ErrorCode.DATABASE_UNAVAILABLE;
  for (const result of [{ error: { message: 'relation does not exist' } }, { throws: new TypeError('fetch failed') }]) {
    const repo = createMessageSupabaseClient({ client: fakeSupabase(result).client, timeoutMs: 1000 });
    await assert.rejects(repo.create(MESSAGE), isUnavailable);
    await assert.rejects(repo.latest(1, 1), isUnavailable);
  }
});

// ── application: UC-7 saveMessage, UC-8 listMessages ─────────────────

function writer() {
  const saved: ChatMessage[] = [];
  const messageWriter: MessageWriter = {
    async create(m) {
      if (saved.some((s) => s.chatId === m.chatId && s.messageId === m.messageId)) return false;
      saved.push(m);
      return true;
    },
  };
  return { saved, saveMessage: createSaveMessage({ messageWriter }) };
}

test('UC-7 saveMessage: нормализует username и пустые строки, повтор — created:false', async () => {
  const { saved, saveMessage } = writer();
  const input = { chatId: 1, messageId: 2, username: '@ivan', firstName: '', text: 'hi', sentAt: SENT_AT };

  const first = await saveMessage(input);
  assert.equal(first.created, true);
  assert.deepEqual(first.message, {
    chatId: 1, messageId: 2, username: 'ivan', firstName: null, lastName: null, text: 'hi', sentAt: SENT_AT,
  });
  assert.equal((await saveMessage(input)).created, false);
  assert.equal(saved.length, 1);
});

test('UC-7 saveMessage: правила — ID, дата, длины; в базу ничего не уходит', async () => {
  const { saved, saveMessage } = writer();
  const ok = { chatId: 1, messageId: 2, sentAt: SENT_AT };
  await rejectsField(saveMessage({ ...ok, chatId: 0 }), 'chatId');
  await rejectsField(saveMessage({ ...ok, chatId: 1.5 }), 'chatId');
  await rejectsField(saveMessage({ ...ok, messageId: -1 }), 'messageId');
  await rejectsField(saveMessage({ ...ok, sentAt: new Date('nope') }), 'sentAt');
  await rejectsField(saveMessage({ ...ok, text: 'x'.repeat(4097) }), 'text');
  await assert.rejects(saveMessage({ ...ok, username: 'u'.repeat(65) }), (err: AppError) => err.data.max === '64');
  assert.equal(saved.length, 0);
});

test('UC-8 listMessages: limit по умолчанию 20, пределы 1–100', async () => {
  const calls: [number, number][] = [];
  const listMessages = createListMessages({ messageReader: { latest: async (c, l) => (calls.push([c, l]), []) } });
  await listMessages({ chatId: 5 });
  await listMessages({ chatId: -100, limit: 100 });
  assert.deepEqual(calls, [[5, 20], [-100, 100]]);
  for (const limit of [0, 101, 2.5]) await rejectsField(listMessages({ chatId: 5, limit }), 'limit');
  await rejectsField(listMessages({ chatId: 0 }), 'chatId');
});

test('createMessageService: юзкейсы собраны поверх одного адаптера', async () => {
  const fake = fakeSupabase({ data: [{ message_id: 1 }] });
  const service = createMessageService({ client: fake.client, timeoutMs: 1000 });
  assert.equal((await service.saveMessage({ chatId: 1, messageId: 1, sentAt: SENT_AT })).created, true);
  assert.deepEqual(argsOf(fake.calls, 'from'), [['telegram_messages']]);
});

// ── functions/_shared/messages: только HTTP ──────────────────────────

const STORED: StoredChatMessage = { ...MESSAGE, createdAt: new Date('2026-01-01T00:00:01.000Z') };

function handlerWith(messages: Partial<MessageService> | null = {}) {
  const calls: unknown[] = [];
  const service: MessageService = {
    saveMessage: async (input) => (calls.push(input), { created: true, message: { ...MESSAGE, ...input } as ChatMessage }),
    listMessages: async (input) => (calls.push(input), [STORED]),
    ...messages,
  };
  const handler = createMessagesHandler({
    secret: SECRET, messages: messages === null ? null : service, logger: silent, maxBodyBytes: 1024,
  });
  return { handler, calls };
}

const get = (handler: (r: Request) => Promise<Response> | Response, query: string, headers = AUTH) =>
  handler(new Request(`${URL_}${query}`, { headers }));

const post = (handler: (r: Request) => Promise<Response> | Response, body: unknown, headers: Record<string, string> = AUTH) =>
  handler(new Request(URL_, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));

const BODY = {
  chat_id: -1001234567890, message_id: 42, username: 'ivan', first_name: 'Иван', last_name: 'Петров',
  text: 'Привет!', sent_at: 1766300000,
};

test('HTTP: без Authorization или с чужим секретом — 401, юзкейсы не вызываются', async () => {
  const { handler, calls } = handlerWith();
  assert.equal((await get(handler, '?chat_id=1', {} as typeof AUTH)).status, 401);
  assert.equal((await get(handler, '?chat_id=1', { authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await post(handler, BODY, {})).status, 401);
  assert.deepEqual(calls, []);
});

test('HTTP POST: snake_case и Unix-время → вход юзкейса; ответ 201 в snake_case', async () => {
  const { handler, calls } = handlerWith();
  const res = await post(handler, BODY);
  assert.equal(res.status, 201);
  assert.deepEqual(calls, [{
    chatId: -1001234567890, messageId: 42, username: 'ivan', firstName: 'Иван', lastName: 'Петров',
    text: 'Привет!', sentAt: SENT_AT,
  }]);
  const body = await res.json();
  assert.equal(body.created, true);
  assert.equal(body.message.first_name, 'Иван');
  assert.equal(body.message.sent_at, '2025-12-21T06:53:20.000Z');
});

test('HTTP POST: повтор — 200 created:false; ISO-дата тоже принимается', async () => {
  const { handler, calls } = handlerWith({
    saveMessage: async (input) => (calls.push(input), { created: false, message: MESSAGE }),
  });
  const res = await post(handler, { ...BODY, sent_at: '2025-12-21T09:53:20+03:00' });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).created, false);
  assert.deepEqual((calls[0] as { sentAt: Date }).sentAt, SENT_AT);
});

test('HTTP GET: chat_id и limit из строки запроса → юзкейс; ответ в snake_case', async () => {
  const { handler, calls } = handlerWith();
  const res = await get(handler, '?chat_id=-100&limit=5');
  assert.equal(res.status, 200);
  assert.deepEqual(calls, [{ chatId: -100, limit: 5 }]);
  const [m] = (await res.json()).messages;
  assert.equal(m.chat_id, -1001234567890);
  assert.equal(m.created_at, '2026-01-01T00:00:01.000Z');
  await get(handler, '?chat_id=7');
  assert.deepEqual(calls[1], { chatId: 7, limit: null });
});

test('HTTP: неверный формат — 400 с полем в snake_case и пояснением', async () => {
  const { handler, calls } = handlerWith();
  const check = async (res: Response, field: string) => {
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.field, field);
    assert.ok(body.message, field);
  };
  await check(await get(handler, ''), 'chat_id');
  await check(await get(handler, '?chat_id=abc'), 'chat_id');
  await check(await get(handler, '?chat_id=1&limit=2.5'), 'limit');
  await check(await post(handler, 'not json'), 'body');
  await check(await post(handler, []), 'body');
  await check(await post(handler, { ...BODY, chat_id: '1' }), 'chat_id');
  await check(await post(handler, { ...BODY, first_name: 5 }), 'first_name');
  await check(await post(handler, { ...BODY, sent_at: 'вчера' }), 'sent_at');
  assert.deepEqual(calls, []);
});

test('HTTP: ValidationError из юзкейса → 400 с пределом из data.max', async () => {
  const { handler } = handlerWith({
    saveMessage: async () => { throw new ValidationError(ErrorCode.MESSAGE_FIELD_INVALID, { data: { field: 'lastName', max: '256' } }); },
  });
  const res = await post(handler, BODY);
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { error: 'bad_request', field: 'last_name', message: 'last_name: строка не длиннее 256 символов' });
});

test('HTTP: метод, тип и размер тела', async () => {
  const { handler } = handlerWith();
  assert.equal((await handler(new Request(URL_, { method: 'DELETE', headers: AUTH }))).status, 405);
  const plain = await handler(new Request(URL_, { method: 'POST', headers: { ...AUTH, 'content-type': 'text/plain' }, body: '{}' }));
  assert.equal(plain.status, 415);
  assert.equal((await post(handler, { ...BODY, text: 'x'.repeat(2000) })).status, 413);
});

test('HTTP: нет базы — 500 configuration; сбой базы — 503 без подробностей; прочее — 500', async () => {
  assert.equal((await get(handlerWith(null).handler, '?chat_id=1')).status, 500);

  const down = handlerWith({
    listMessages: async () => {
      throw new ExternalServiceError(ErrorCode.DATABASE_UNAVAILABLE, { details: 'Postgres: password authentication failed' });
    },
  });
  const res = await get(down.handler, '?chat_id=1');
  assert.equal(res.status, 503);
  assert.deepEqual(await res.json(), { error: 'database' });

  const bug = handlerWith({ listMessages: async () => { throw new TypeError('oops'); } });
  assert.equal((await get(bug.handler, '?chat_id=1')).status, 500);
});
