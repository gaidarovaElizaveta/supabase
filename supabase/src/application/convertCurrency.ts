/**
 * UC-3 convertCurrency — команда /convert <сумма> <из> [в].
 * Правила: сумма > 0 и ≤ 10¹²; коды — 3 буквы и есть в справочнике Frankfurter.
 * Без целевой валюты — курс к нескольким популярным.
 */
import { ErrorCode, NotFoundError, ValidationError } from '../shared/errors.ts';
import type { Logger } from '../shared/logger.ts';
import type { Conversion } from '../shared/models.ts';
import { convertPresenter } from '../presentation/telegram/presenters/convertPresenter.ts';
import type { CurrencyCatalog } from './currencyCatalog.ts';
import { presentErrors, type Reply, textReply } from './reply.ts';

const MAX_AMOUNT = 1e12;
const DEFAULT_TARGETS = ['USD', 'EUR', 'GBP', 'CNY', 'JPY', 'CHF'];
const MAX_DEFAULT_TARGETS = 5;

export interface RatesClient {
  getLatestRates(base: string, symbols: string[]): Promise<{ date: string; rates: Record<string, number> }>;
}

/** Сумма уже разобрана в presentation (запятая → точка). */
export interface ConvertInput {
  amount: number;
  from?: string;
  to?: string | null;
}

export type ConvertCurrency = (input: ConvertInput) => Promise<Reply>;

function checkAmount(amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0) throw new ValidationError(ErrorCode.AMOUNT_INVALID);
  if (amount > MAX_AMOUNT) throw new ValidationError(ErrorCode.AMOUNT_TOO_LARGE);
}

function checkCurrency(raw: string | undefined, supported: Set<string>): string {
  const code = String(raw ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(code)) throw new ValidationError(ErrorCode.CURRENCY_CODE_INVALID, { data: { raw: raw ?? '' } });
  if (!supported.has(code)) throw new NotFoundError(ErrorCode.CURRENCY_NOT_SUPPORTED, { data: { code } });
  return code;
}

export function createConvertCurrency({ ratesClient, catalog, logger }: {
  ratesClient: RatesClient;
  catalog: CurrencyCatalog;
  logger: Pick<Logger, 'warn'>;
}): ConvertCurrency {
  return function convertCurrency({ amount, from: rawFrom, to: rawTo }) {
    return presentErrors(
      async () => {
        checkAmount(amount);
        const supported = await catalog.supportedCodes();
        const from = checkCurrency(rawFrom, supported);
        const to = rawTo ? checkCurrency(rawTo, supported) : null;
        return textReply(convertPresenter.conversion(await convert(amount, from, to, supported)));
      },
      convertPresenter,
      logger,
    );
  };

  async function convert(amount: number, from: string, to: string | null, supported: Set<string>): Promise<Conversion> {
    const targets = to
      ? [to]
      : DEFAULT_TARGETS.filter((c) => c !== from && supported.has(c)).slice(0, MAX_DEFAULT_TARGETS);

    if (targets.length === 1 && targets[0] === from) {
      return { amount, from, date: null, results: [{ currency: from, rate: 1, value: amount }] };
    }

    const { date, rates } = await ratesClient.getLatestRates(from, targets);
    return {
      amount,
      from,
      date,
      results: targets
        .filter((c) => typeof rates[c] === 'number')
        .map((currency) => ({ currency, rate: rates[currency], value: amount * rates[currency] })),
    };
  }
}
