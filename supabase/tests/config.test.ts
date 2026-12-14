/**
 * Конфигурация из окружения: обязательные переменные, формат WEBHOOK_SECRET, адрес webhook.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ConfigError, loadConfig, webhookUrl } from '../src/config.ts';

// Фейковые значения в правильном формате: до сети дело не доходит.
const VALID = {
  TELEGRAM_TOKEN: '123456:test-token',
  WEATHER_API_KEY: 'test-weather-key',
  WEBHOOK_SECRET: 'a'.repeat(43),
};

test('все обязательные переменные заданы — конфигурация собрана', () => {
  const config = loadConfig({ ...VALID, SUPABASE_URL: 'https://abc.supabase.co/' });
  assert.equal(config.telegramToken, VALID.TELEGRAM_TOKEN);
  assert.equal(config.jokeApiUrl, 'https://v2.jokeapi.dev');
  assert.equal(config.dogApiUrl, 'https://dog.ceo/api');
  assert.equal(webhookUrl(config), 'https://abc.supabase.co/functions/v1/telegram-webhook');
  assert.ok(Object.isFrozen(config));
});

for (const name of Object.keys(VALID)) {
  test(`без ${name} — ConfigError с именем переменной, без значений`, () => {
    const env = { ...VALID, [name]: '  ' };
    assert.throws(() => loadConfig(env), (err: Error) => {
      assert.ok(err instanceof ConfigError);
      assert.match(err.message, new RegExp(name));
      for (const value of Object.values(VALID)) assert.ok(!err.message.includes(value), 'значение не попадает в текст');
      return true;
    });
  });
}

test('пустое окружение — перечислены все обязательные', () => {
  assert.throws(() => loadConfig({}), /TELEGRAM_TOKEN, WEATHER_API_KEY, WEBHOOK_SECRET/);
});

test('WEBHOOK_SECRET: короткий или с недопустимыми символами — ConfigError', () => {
  for (const bad of ['short', 'a'.repeat(31), `${'a'.repeat(40)}!`, 'a'.repeat(257)]) {
    assert.throws(() => loadConfig({ ...VALID, WEBHOOK_SECRET: bad }), ConfigError, bad);
  }
});

test('адрес webhook — только https SUPABASE_URL', () => {
  assert.throws(() => webhookUrl(loadConfig(VALID)), ConfigError);
  assert.throws(() => webhookUrl(loadConfig({ ...VALID, SUPABASE_URL: 'http://kong:8000' })), ConfigError);
});
