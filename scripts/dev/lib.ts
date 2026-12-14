/**
 * Общие помощники для локальной разработки (deno task dev:*).
 *
 * Состояние между запусками (PID и адрес туннеля, его лог) лежит в папке .dev/ —
 * она в .gitignore. Задачи запускаются из корня репозитория (там, где deno.json).
 */

/** Переменные dev-бота. Образец — supabase/functions/.env.example. */
export const ENV_FILE = 'supabase/functions/.env.local';
/** Папка с состоянием туннеля. */
export const STATE_DIR = '.dev';
/** Порт шлюза Kong локального Supabase (по умолчанию 54321, [api] port в config.toml). */
export const API_URL = 'http://127.0.0.1:54321';
/** Путь функции, на которую Telegram шлёт обновления. */
export const WEBHOOK_PATH = '/functions/v1/telegram-webhook';

/** Короткий вывод шагов: «▸ шаг», «✓ готово», «✗ ошибка». */
export const log = {
  step: (msg: string) => console.log(`\n▸ ${msg}`),
  ok: (msg: string) => console.log(`  ✓ ${msg}`),
  info: (msg: string) => console.log(`  ${msg}`),
};

/** Понятная ошибка для человека: печатаем текст и подсказку, без стека. */
export function fail(message: string, hint?: string): never {
  console.error(`\n✗ ${message}`);
  if (hint) console.error(`  ${hint}`);
  Deno.exit(1);
}

/**
 * Читает supabase/functions/.env.local (формат KEY=VALUE, # — комментарий).
 * Значения нигде не печатаются.
 */
export async function readEnvFile(path = ENV_FILE): Promise<Record<string, string>> {
  let text: string;
  try {
    text = await Deno.readTextFile(path);
  } catch {
    fail(
      `Нет файла ${path}`,
      `Создайте его из образца и заполните: cp supabase/functions/.env.example ${path}`,
    );
  }
  const env: Record<string, string> = {};
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return env;
}

/** Запускает команду и ждёт её. stdout/stderr идут прямо в терминал. */
export async function run(cmd: string, args: string[]): Promise<boolean> {
  try {
    const { success } = await new Deno.Command(cmd, { args, stdout: 'inherit', stderr: 'inherit' }).output();
    return success;
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return false;
    throw err;
  }
}

/** Запускает команду молча и возвращает её stdout (или null, если команды нет / она упала). */
export async function capture(cmd: string, args: string[]): Promise<string | null> {
  try {
    const out = await new Deno.Command(cmd, { args, stdout: 'piped', stderr: 'null' }).output();
    return out.success ? new TextDecoder().decode(out.stdout).trim() : null;
  } catch {
    return null;
  }
}

export async function readState(name: string): Promise<string | null> {
  try {
    return (await Deno.readTextFile(`${STATE_DIR}/${name}`)).trim() || null;
  } catch {
    return null;
  }
}
