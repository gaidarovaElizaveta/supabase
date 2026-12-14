/**
 * Минимальный логгер с маскированием секретов.
 * Любая строка, совпадающая с зарегистрированным секретом, заменяется на ***.
 * Логи Edge Functions видны в Dashboard → Edge Functions → Logs.
 */
export interface Logger {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

const secrets = new Set<string>();

export function registerSecret(value: string | undefined): void {
  if (typeof value === 'string' && value.length >= 8) secrets.add(value);
}

function redact(value: unknown): string {
  let text = value instanceof Error ? `${value.name}: ${value.message}` : String(value);
  if (value instanceof Error && value.cause) text += ` (cause: ${redact(value.cause)})`;
  for (const secret of secrets) text = text.split(secret).join('***');
  return text;
}

function write(level: 'INFO' | 'WARN' | 'ERROR', args: unknown[]): void {
  const line = `${level.padEnd(5)} ${args.map(redact).join(' ')}`;
  (level === 'INFO' ? console.log : console.error)(line);
}

export const logger: Logger = {
  info: (...args) => write('INFO', args),
  warn: (...args) => write('WARN', args),
  error: (...args) => write('ERROR', args),
};
