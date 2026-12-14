/**
 * HTTP-помощники Edge Functions. Только Web API (Request, Response, crypto.subtle):
 * одинаково работают в Supabase Edge Runtime (Deno) и в Node (тесты).
 */
import { ConfigError, type Env, loadConfig, type Config } from '../../src/config.ts';
import { logger } from '../../src/shared/logger.ts';

export type Handler = (req: Request) => Promise<Response> | Response;

const BASE_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8' },
  });
}

export function text(body: string, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { ...BASE_HEADERS, 'content-type': 'text/plain; charset=utf-8', ...extra } });
}

export const methodNotAllowed = (allow: string) => text('method not allowed', 405, { allow });

/**
 * Сравнение секретов за постоянное время, независимо от длины — без утечки по таймингу:
 * сравниваем SHA-256 обоих значений побайтно, не выходя из цикла досрочно.
 */
export async function isValidSecret(received: string | null, expected: string): Promise<boolean> {
  if (typeof received !== 'string' || received === '') return false;
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [a, b] = await Promise.all([digest(received), digest(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Загружает конфигурацию и собирает обработчик. Если обязательной переменной нет,
 * функция не падает молча: одна строка в лог (без значений) и 500 на каждый запрос.
 */
export function withConfig(env: Env, build: (config: Config) => Handler): Handler {
  try {
    return build(loadConfig(env));
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    logger.error(`✖ Ошибка конфигурации: ${err.message}`);
    return () => json({ error: 'configuration' }, 500);
  }
}
