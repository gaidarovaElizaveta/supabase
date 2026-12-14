/**
 * Адаптер: Frankfurter (курсы ЕЦБ, без ключа).
 * Документация: https://frankfurter.dev/
 */
import { ErrorCode, ExternalServiceError } from '../shared/errors.ts';
import { HttpError, requestJson } from './httpClient.ts';

const BASE_URL = 'https://api.frankfurter.dev/v1';

export function createFrankfurterClient({ timeoutMs }: { timeoutMs: number }) {
  async function get(path: string, params?: Record<string, string>) {
    const url = new URL(`${BASE_URL}${path}`);
    if (params) url.search = String(new URLSearchParams(params));
    try {
      return await requestJson(url, { timeoutMs });
    } catch (err) {
      const apiMessage = err instanceof HttpError ? err.data?.message : undefined;
      throw new ExternalServiceError(ErrorCode.RATES_UNAVAILABLE, {
        cause: err,
        details: `Frankfurter: ${apiMessage ?? (err as Error).message}`,
      });
    }
  }

  return {
    /** Код → название, напр. { USD: 'United States Dollar' }. */
    getCurrencies(): Promise<Record<string, string>> {
      return get('/currencies');
    },

    async getLatestRates(base: string, symbols: string[]): Promise<{ base: string; date: string; rates: Record<string, number> }> {
      const { date, rates } = await get('/latest', { base, symbols: symbols.join(',') });
      return { base, date, rates };
    },
  };
}
