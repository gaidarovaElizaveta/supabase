/**
 * /joke (UC-5) и /dog (UC-6): критерии приёмки из docs/specs/03-joke.md и 04-dog.md.
 * Внешние API подменяются: адаптеры — через подмену fetch, юзкейсы — фейковыми клиентами.
 */
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createJokeApiClient } from '../src/adapters/jokeApiClient.ts';
import { createDogCeoClient } from '../src/adapters/dogCeoClient.ts';
import { createGetJoke } from '../src/application/getJoke.ts';
import { createGetRandomDogPhoto } from '../src/application/getRandomDogPhoto.ts';
import { createShowHelp } from '../src/application/showHelp.ts';
import { createCommandController } from '../src/presentation/telegram/commandController.ts';
import { ErrorCode, ExternalServiceError, NotFoundError } from '../src/shared/errors.ts';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Подменяет fetch: запоминает URL и отвечает заданным статусом и телом. */
function stubFetch(status, body) {
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    if (status === 'network') throw new TypeError('fetch failed');
    return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
  };
  return urls;
}

const silentLogger = { info() {}, warn() {}, error() {} };
const JOKE_URL = 'https://jokes.test';
const DOG_URL = 'https://dogs.test/api';
const HINT = 'Формат: /joke или /joke &lt;категория&gt;\nНапример: /joke programming';

// ── Adapters ─────────────────────────────────────────────────────────

test('jokeApiClient: safe-mode, single и twopart → Joke', async () => {
  const client = createJokeApiClient({ baseUrl: JOKE_URL, timeoutMs: 1000 });

  const urls = stubFetch(200, { error: false, category: 'Programming', type: 'twopart', setup: 'Q?', delivery: 'A.' });
  assert.deepEqual(await client.getRandom('programming'), { category: 'Programming', parts: ['Q?', 'A.'] });
  assert.equal(urls[0], 'https://jokes.test/joke/programming?safe-mode');

  stubFetch(200, { error: false, category: 'Pun', type: 'single', joke: 'Ha.' });
  assert.deepEqual(await client.getRandom('Any'), { category: 'Pun', parts: ['Ha.'] });
});

test('jokeApiClient: 400 + code 106 → JOKE_NOT_FOUND, остальное → JOKE_UNAVAILABLE', async () => {
  const client = createJokeApiClient({ baseUrl: JOKE_URL, timeoutMs: 1000 });

  stubFetch(400, { error: true, code: 106, message: 'No matching joke found' });
  await assert.rejects(
    client.getRandom('foo'),
    (err) => err instanceof NotFoundError && err.code === ErrorCode.JOKE_NOT_FOUND && err.data.category === 'foo',
  );

  for (const [status, body] of [[500, { error: true, internalError: true }], [200, 'not json'], [200, { type: 'single' }], ['network']]) {
    stubFetch(status, body);
    await assert.rejects(client.getRandom('Any'), (err) => err.code === ErrorCode.JOKE_UNAVAILABLE, `status ${status}`);
  }
});

test('dogCeoClient: ссылка при success, иначе DOG_UNAVAILABLE', async () => {
  const client = createDogCeoClient({ baseUrl: DOG_URL, timeoutMs: 1000 });

  const urls = stubFetch(200, { status: 'success', message: 'https://images.dog.ceo/breeds/pug/1.jpg' });
  assert.equal(await client.getRandomImage(), 'https://images.dog.ceo/breeds/pug/1.jpg');
  assert.equal(urls[0], 'https://dogs.test/api/breeds/image/random');

  for (const [status, body] of [[200, { status: 'error', message: 'x' }], [503, {}], ['network']]) {
    stubFetch(status, body);
    await assert.rejects(client.getRandomImage(), (err) => err.code === ErrorCode.DOG_UNAVAILABLE);
  }
});

// ── Application ──────────────────────────────────────────────────────

test('UC-5 getJoke: Any по умолчанию, только латиница, тексты от presenter', async () => {
  const asked = [];
  const getJoke = createGetJoke({
    jokeClient: { getRandom: async (c) => (asked.push(c), { category: c, parts: ['What do you call a pile of kittens?', 'A meowntain.'] }) },
    logger: silentLogger,
  });

  assert.equal((await getJoke({})).text, '😄 What do you call a pile of kittens?\n\nA meowntain.'); // AC-1, AC-4
  await getJoke({ category: 'PROGRAMMING' });
  assert.deepEqual(asked, ['Any', 'PROGRAMMING']);

  for (const bad of ['../x', 'a?b', 'шутка', 'x'.repeat(21)]) {
    assert.match((await getJoke({ category: bad })).text, /^❌ Не нашёл шуток в категории «/, bad);
  }
  assert.equal(asked.length, 2, 'недопустимая категория не доходит до JokeAPI');

  const single = createGetJoke({ jokeClient: { getRandom: async () => ({ category: 'Pun', parts: ['<b>Ha</b> & co'] }) }, logger: silentLogger });
  assert.equal((await single({ category: 'pun' })).text, '😄 &lt;b&gt;Ha&lt;/b&gt; &amp; co'); // AC-5 + экранирование
});

test('UC-5 getJoke: «не нашёл» и «сервис недоступен»', async () => {
  const notFound = createGetJoke({
    jokeClient: { getRandom: async (c) => { throw new NotFoundError(ErrorCode.JOKE_NOT_FOUND, { data: { category: c } }); } },
    logger: silentLogger,
  });
  assert.equal((await notFound({ category: 'foo' })).text, `❌ Не нашёл шуток в категории «foo».\n${HINT}`); // AC-6

  const down = createGetJoke({
    jokeClient: { getRandom: async () => { throw new ExternalServiceError(ErrorCode.JOKE_UNAVAILABLE); } },
    logger: silentLogger,
  });
  assert.equal((await down({})).text, '⚠️ Сервис шуток сейчас недоступен, попробуй позже.'); // AC-8
});

test('UC-6 getRandomDogPhoto: только https://images.dog.ceo', async () => {
  const make = (url) => createGetRandomDogPhoto({ dogClient: { getRandomImage: async () => url }, logger: silentLogger })();

  assert.deepEqual(await make('https://images.dog.ceo/breeds/pug/1.jpg'), { photo: 'https://images.dog.ceo/breeds/pug/1.jpg' });
  for (const bad of ['http://images.dog.ceo/a.jpg', 'https://evil.test/a.jpg', 'https://images.dog.ceo.evil.test/a.jpg', 'не ссылка']) {
    assert.deepEqual(await make(bad), { text: '⚠️ Сервис с фото собак сейчас недоступен, попробуй позже.' }, bad);
  }
});

// ── Presentation: commandController ──────────────────────────────────

function setup({ getJoke, getRandomDogPhoto, sendPhoto } = {}) {
  const sent = [];
  const handle = createCommandController({
    telegram: {
      sendMessage: async (chatId, text) => sent.push({ chatId, text }),
      sendPhoto: sendPhoto ?? (async (chatId, photo) => sent.push({ chatId, photo })),
    },
    useCases: {
      showHelp: createShowHelp(),
      getJoke: getJoke ?? (async ({ category }) => ({ text: `joke:${category ?? 'Any'}` })),
      getRandomDogPhoto: getRandomDogPhoto ?? (async () => ({ photo: 'https://images.dog.ceo/breeds/pug/1.jpg' })),
    },
    logger: silentLogger,
    getBotUsername: async () => 'my_bot',
  });
  const send = (text, type = 'private') =>
    handle({ update_id: 1, message: { message_id: 1, text, chat: { id: 42, type }, from: { first_name: 'Аня' } } });
  return { sent, send };
}

test('/joke: категория — одно слово, лишние слова → подсказка без вызова юзкейса', async () => {
  const { sent, send } = setup();
  await send('/joke');
  assert.equal(sent.at(-1).text, 'joke:Any');

  await send('/Joke@my_bot PROGRAMMING', 'group'); // AC-3
  assert.equal(sent.at(-1).text, 'joke:PROGRAMMING');

  const before = sent.length;
  await send('/joke@other_bot programming', 'group'); // команда другому боту
  assert.equal(sent.length, before);

  await send('/joke programming please'); // AC-7
  assert.equal(sent.at(-1).text, `🤔 Не понял запрос.\n${HINT}`);
});

test('/dog: фото картинкой, слова игнорируются, Telegram не отправил фото', async () => {
  const { sent, send } = setup();
  await send('/dog пожалуйста'); // AC-1, AC-4
  assert.deepEqual(sent.at(-1), { chatId: 42, photo: 'https://images.dog.ceo/breeds/pug/1.jpg' });

  const dogDown = setup({ getRandomDogPhoto: async () => ({ text: '⚠️ Сервис с фото собак сейчас недоступен, попробуй позже.' }) });
  await dogDown.send('/dog'); // AC-5
  assert.equal(dogDown.sent.at(-1).text, '⚠️ Сервис с фото собак сейчас недоступен, попробуй позже.');

  const tgFails = setup({ sendPhoto: async () => { throw new Error('Telegram sendPhoto: failed to get HTTP URL content'); } });
  await tgFails.send('/dog'); // AC-6
  assert.equal(tgFails.sent.at(-1).text, '⚠️ Не получилось отправить фото, попробуй ещё раз.');
});

test('Ответ по умолчанию: в личке — список команд, в группе бот молчит', async () => {
  const { sent, send } = setup();
  await send('привет'); // AC-10 (joke), AC-8 (dog)
  assert.match(sent.at(-1).text, /^Рад буду помочь, выбери команду:\n/);
  for (const c of ['/start', '/convert', '/weather', '/joke', '/dog']) assert.ok(sent.at(-1).text.includes(c), c);

  const before = sent.length;
  await send('/stats', 'group');
  await send('привет', 'supergroup');
  assert.equal(sent.length, before);
});
