/**
 * /start, /weather, /convert: разбор команд, юзкейсы UC-1…UC-4 и контроллер.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCommand, parseConvertArgs } from '../src/presentation/telegram/parseCommand.ts';
import { createCommandController } from '../src/presentation/telegram/commandController.ts';
import { createShowHelp } from '../src/application/showHelp.ts';
import { createGetCurrentWeather } from '../src/application/getCurrentWeather.ts';
import { createCurrencyCatalog } from '../src/application/currencyCatalog.ts';
import { createConvertCurrency } from '../src/application/convertCurrency.ts';
import { createListCurrencies } from '../src/application/listCurrencies.ts';
import { ErrorCode, ExternalServiceError, NotFoundError } from '../src/shared/errors.ts';

const silentLogger = { info() {}, warn() {}, error() {} };

test('parseCommand', () => {
  assert.deepEqual(parseCommand('/weather  Нижний Новгород '), {
    command: 'weather', mention: null, argsText: 'Нижний Новгород', args: ['Нижний', 'Новгород'],
  });
  assert.equal(parseCommand('/Convert@my_bot 100 usd').mention, 'my_bot');
  assert.equal(parseCommand('/convert@my_bot 100 usd').command, 'convert');
  assert.equal(parseCommand('привет'), null);
});

test('parseConvertArgs: запятая в сумме, служебные слова to / в / in', () => {
  assert.deepEqual(parseConvertArgs(['10,5', 'usd', 'to', 'eur']), { amount: 10.5, from: 'usd', to: 'eur' });
  assert.deepEqual(parseConvertArgs(['100', 'USD', 'в', 'EUR']), { amount: 100, from: 'USD', to: 'EUR' });
  assert.deepEqual(parseConvertArgs(['50', 'EUR']), { amount: 50, from: 'EUR', to: null });
  assert.ok(Number.isNaN(parseConvertArgs(['abc', 'USD']).amount));
});

// ── UC-1 ─────────────────────────────────────────────────────────────

test('UC-1 showHelp: приветствие из ТЗ с именем', async () => {
  const { text } = await createShowHelp()({ firstName: 'Аня' });
  assert.equal(
    text,
    '👋 Привет, Аня! Я умею конвертировать валюты, показывать погоду, шутить и присылать фото собак.\n'
      + 'Попробуй, например:\n/convert 100 USD EUR\n/weather Минск\n/joke programming\n/dog',
  );
  assert.match((await createShowHelp()({})).text, /^👋 Привет! /);
});

// ── UC-2 ─────────────────────────────────────────────────────────────

const WEATHER = {
  city: 'Минск', region: 'Minsk', country: 'Belarus', localTime: '2026-12-07 15:00',
  temperatureC: -2, feelsLikeC: -6, condition: 'Облачно', humidity: 80, windKph: 18, pressureMb: 1013,
};

test('UC-2 getCurrentWeather: погода, правила ввода, ошибки сервиса', async () => {
  const asked = [];
  const getCurrentWeather = createGetCurrentWeather({
    weatherClient: { getCurrent: async (city) => (asked.push(city), WEATHER) },
    logger: silentLogger,
  });
  assert.match((await getCurrentWeather({ city: 'Минск' })).text, /📍 <b>Минск, Minsk, Belarus<\/b>[\s\S]*−?-2 °C/);
  assert.deepEqual(asked, ['Минск']);

  assert.equal((await getCurrentWeather({ city: '' })).text, '⚠️ Укажи город, например: /weather Москва');
  assert.equal((await getCurrentWeather({ city: 'x'.repeat(101) })).text, '⚠️ Слишком длинное название города.');
  assert.equal(asked.length, 1, 'неверный ввод не доходит до API');

  const notFound = createGetCurrentWeather({
    weatherClient: { getCurrent: async (city) => { throw new NotFoundError(ErrorCode.CITY_NOT_FOUND, { data: { city } }); } },
    logger: silentLogger,
  });
  assert.equal((await notFound({ city: '<b>' })).text, '⚠️ Город «&lt;b&gt;» не найден.');

  const down = createGetCurrentWeather({
    weatherClient: { getCurrent: async () => { throw new ExternalServiceError(ErrorCode.WEATHER_UNAVAILABLE); } },
    logger: silentLogger,
  });
  assert.equal((await down({ city: 'Минск' })).text, '⚠️ Сервис погоды сейчас недоступен, попробуй позже.');
});

// ── UC-3, UC-4 ───────────────────────────────────────────────────────

function fakeRatesClient() {
  const calls = { currencies: 0 };
  return {
    calls,
    getCurrencies: async () => {
      calls.currencies++;
      return { USD: 'Dollar', EUR: 'Euro', GBP: 'Pound', JPY: 'Yen' };
    },
    getLatestRates: async (base, symbols) => ({
      base, date: '2026-12-03', rates: Object.fromEntries(symbols.map((s) => [s, 2])),
    }),
  };
}

function currencyUseCases(ratesClient = fakeRatesClient()) {
  const catalog = createCurrencyCatalog({ ratesClient });
  return {
    convertCurrency: createConvertCurrency({ ratesClient, catalog, logger: silentLogger }),
    listCurrencies: createListCurrencies({ catalog, logger: silentLogger }),
  };
}

test('UC-3 convertCurrency: в одну валюту, к популярным, ошибки ввода', async () => {
  const { convertCurrency } = currencyUseCases();
  const one = await convertCurrency({ amount: 10.5, from: 'usd', to: 'eur' });
  assert.match(one.text, /<b>21 EUR<\/b>/);
  assert.match(one.text, /Курс ЕЦБ на 2026-12-03/);

  const many = await convertCurrency({ amount: 1, from: 'USD', to: null });
  assert.deepEqual([...many.text.matchAll(/<b>[\d,\s]+ ([A-Z]{3})<\/b>/g)].map((m) => m[1]), ['EUR', 'GBP', 'JPY']);

  const text = async (input) => (await convertCurrency(input)).text;
  assert.match(await text({ amount: -1, from: 'USD' }), /Сумма должна быть положительным числом/);
  assert.match(await text({ amount: NaN, from: 'USD' }), /Сумма должна быть положительным числом/);
  assert.equal(await text({ amount: 2e12, from: 'USD' }), '⚠️ Слишком большая сумма.');
  assert.match(await text({ amount: 1, from: 'US' }), /«US» не похоже на код валюты/);
  assert.match(await text({ amount: 1, from: 'RUB' }), /Валюта RUB не поддерживается/);
});

test('UC-4 listCurrencies + общий кеш справочника валют', async () => {
  const ratesClient = fakeRatesClient();
  const { listCurrencies, convertCurrency } = currencyUseCases(ratesClient);
  assert.match((await listCurrencies()).text, /Поддерживаемые валюты: EUR, GBP, JPY, USD$/);
  await convertCurrency({ amount: 1, from: 'USD', to: 'EUR' });
  assert.equal(ratesClient.calls.currencies, 1);
});

test('UC-3 / UC-4: Frankfurter недоступен', async () => {
  const ratesClient = {
    getCurrencies: async () => { throw new ExternalServiceError(ErrorCode.RATES_UNAVAILABLE); },
  };
  const { listCurrencies } = currencyUseCases(ratesClient);
  assert.equal((await listCurrencies()).text, '⚠️ Сервис курсов валют сейчас недоступен, попробуй позже.');
});

// ── Контроллер ───────────────────────────────────────────────────────

test('commandController: команды попадают в свои юзкейсы, разбор аргументов в presentation', async () => {
  const sent = [];
  const calls = [];
  const spy = (name) => async (input) => (calls.push([name, input]), { text: name });
  const handle = createCommandController({
    telegram: { sendMessage: async (chatId, text) => sent.push({ chatId, text }) },
    useCases: {
      showHelp: spy('showHelp'),
      getCurrentWeather: spy('getCurrentWeather'),
      convertCurrency: spy('convertCurrency'),
      listCurrencies: spy('listCurrencies'),
      getJoke: spy('getJoke'),
      getRandomDogPhoto: spy('getRandomDogPhoto'),
    },
    logger: silentLogger,
  });
  const msg = (text) => ({ update_id: 1, message: { message_id: 1, text, chat: { id: 42, type: 'private' }, from: { first_name: 'Аня' } } });

  await handle(msg('/start'));
  await handle(msg('/weather  Нижний   Новгород'));
  await handle(msg('/convert 100 USD to EUR'));
  await handle(msg('/convert'));
  assert.deepEqual(calls, [
    ['showHelp', { firstName: 'Аня' }],
    ['getCurrentWeather', { city: 'Нижний Новгород' }],
    ['convertCurrency', { amount: 100, from: 'USD', to: 'EUR' }],
    ['listCurrencies', undefined],
  ]);
  assert.deepEqual(sent.map((s) => s.text), ['showHelp', 'getCurrentWeather', 'convertCurrency', 'listCurrencies']);
});

test('commandController: непредвиденная ошибка юзкейса → общий текст', async () => {
  const sent = [];
  const handle = createCommandController({
    telegram: { sendMessage: async (chatId, text) => sent.push(text) },
    useCases: { getCurrentWeather: async () => { throw new TypeError('boom'); } },
    logger: silentLogger,
  });
  await handle({ update_id: 1, message: { message_id: 1, text: '/weather Минск', chat: { id: 1, type: 'private' } } });
  assert.deepEqual(sent, ['⚠️ Что-то пошло не так. Попробуй ещё раз чуть позже.']);
});
