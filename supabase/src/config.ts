/**
 * Конфигурация — только из переменных окружения.
 *
 * Функция чистая: получает объект окружения (в Edge Function — Deno.env.toObject(),
 * в тестах — обычный объект) и ничего не читает сама. Секреты в Supabase задаются
 * командой `supabase secrets set` и попадают в окружение функции; в репозитории их нет.
 * Образец со списком переменных — supabase/functions/.env.example.
 */
import { registerSecret } from './shared/logger.ts';

// Telegram разрешает в secret_token только A-Z a-z 0-9 _ - и длину 1..256; берём от 32 символов.
const WEBHOOK_SECRET_FORMAT = /^[A-Za-z0-9_-]{32,256}$/;
const GENERATE_HINT = 'openssl rand -base64 48 | tr -d "=+/\\n" | cut -c1-48';

export type Env = Record<string, string | undefined>;

export interface Config {
  telegramToken: string;
  weatherApiKey: string;
  /** Общий секрет («печать») между Telegram и нами: Telegram получает его в setWebhook. */
  webhookSecret: string;
  /** https://<ref>.supabase.co — Supabase задаёт сам; из него строится адрес webhook. */
  supabaseUrl: string | null;
  /**
   * Ключ service_role (SUPABASE_SERVICE_ROLE_KEY) — Supabase задаёт сам. Нужен только функции messages:
   * с ним supabase-js ходит в PostgREST. Обходит RLS, поэтому живёт только на сервере.
   */
  supabaseServiceRoleKey: string | null;
  /** Адреса внешних API без ключа. Переопределяются для проверки отказов (AC «неверный адрес»). */
  jokeApiUrl: string;
  dogApiUrl: string;
  httpTimeoutMs: number;
  maxBodyBytes: number;
}

/** Без обязательных настроек бот не работает: функция отвечает 500 и пишет одну строку в лог. */
export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export function loadConfig(env: Env): Config {
  const missing: string[] = [];
  const required = (name: string) => {
    const value = env[name]?.trim();
    if (!value) missing.push(name);
    return value ?? '';
  };

  const telegramToken = required('TELEGRAM_TOKEN');
  const weatherApiKey = required('WEATHER_API_KEY');
  const webhookSecret = required('WEBHOOK_SECRET');

  if (missing.length > 0) {
    throw new ConfigError(`Не заданы переменные окружения: ${missing.join(', ')}. Задайте их: supabase secrets set …`);
  }
  if (!WEBHOOK_SECRET_FORMAT.test(webhookSecret)) {
    throw new ConfigError(`WEBHOOK_SECRET: 32–256 символов из A-Z a-z 0-9 _ -. Сгенерировать: ${GENERATE_HINT}`);
  }

  registerSecret(telegramToken);
  registerSecret(weatherApiKey);
  registerSecret(webhookSecret);
  const supabaseServiceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() || null;
  registerSecret(supabaseServiceRoleKey ?? undefined);

  return Object.freeze({
    telegramToken,
    weatherApiKey,
    webhookSecret,
    supabaseUrl: env.SUPABASE_URL?.trim().replace(/\/+$/, '') || null,
    supabaseServiceRoleKey,
    jokeApiUrl: env.JOKE_API_URL?.trim() || 'https://v2.jokeapi.dev',
    dogApiUrl: env.DOG_API_URL?.trim() || 'https://dog.ceo/api',
    httpTimeoutMs: 8_000,
    maxBodyBytes: 256 * 1024,
  });
}

/** Адрес Edge Function telegram-webhook в облачном проекте. */
export function webhookUrl(config: Pick<Config, 'supabaseUrl'>): string {
  if (!config.supabaseUrl?.startsWith('https://')) {
    throw new ConfigError('SUPABASE_URL должен быть https-адресом проекта (в облаке Supabase задаёт его сам)');
  }
  return `${config.supabaseUrl}/functions/v1/telegram-webhook`;
}
