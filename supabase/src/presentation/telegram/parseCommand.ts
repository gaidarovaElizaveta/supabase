/**
 * Разбор аргументов: текст сообщения → команда и её аргументы.
 *   "/weather Нижний Новгород"   → { command: 'weather', argsText: 'Нижний Новгород', args: [...] }
 *   "/convert@MyBot 100 usd eur" → { command: 'convert', mention: 'MyBot', args: ['100','usd','eur'] }
 */
const COMMAND_RE = /^\/([a-z0-9_]{1,32})(?:@([a-z0-9_]{3,64}))?(?:\s+([\s\S]*))?$/i;

export interface ParsedCommand {
  command: string;
  mention: string | null;
  argsText: string;
  args: string[];
}

/** null, если текст — не команда. */
export function parseCommand(text: string | undefined | null): ParsedCommand | null {
  const match = COMMAND_RE.exec((text ?? '').trim());
  if (!match) return null;
  const [, command, mention = null, rest = ''] = match;
  const argsText = rest.trim();
  return {
    command: command.toLowerCase(),
    mention,
    argsText,
    args: argsText ? argsText.split(/\s+/) : [],
  };
}

/**
 * Аргументы /convert: «100 USD EUR», «100 usd to eur», «10,5 USD в EUR».
 * Только разбор: сумма → число (запятая как точка), служебные слова to / в / in пропускаются.
 * Проверки (сумма > 0, коды валют) — в юзкейсе.
 */
export function parseConvertArgs(args: string[]): { amount: number; from: string | undefined; to: string | null } {
  const [rawAmount, from, ...rest] = args;
  const amount = Number(String(rawAmount ?? '').replace(',', '.'));
  const to = rest.find((w) => !/^(to|в|in)$/i.test(w)) ?? null;
  return { amount, from, to };
}
