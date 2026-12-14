/**
 * Справочник поддерживаемых валют — общий для UC-3 и UC-4.
 * Кешируется на 12 часов в памяти инстанса функции: список валют ЕЦБ меняется редко.
 * Edge Function живёт недолго, поэтому после холодного старта справочник запрашивается заново.
 */
const CATALOG_TTL_MS = 12 * 60 * 60 * 1000;

export interface CurrenciesSource {
  getCurrencies(): Promise<Record<string, string>>;
}

export interface CurrencyCatalog {
  supportedCodes(): Promise<Set<string>>;
}

export function createCurrencyCatalog({ ratesClient, now = Date.now }: { ratesClient: CurrenciesSource; now?: () => number }): CurrencyCatalog {
  let catalog: { codes: Set<string>; expiresAt: number } | null = null;

  return {
    async supportedCodes() {
      if (!catalog || catalog.expiresAt < now()) {
        const currencies = await ratesClient.getCurrencies();
        catalog = { codes: new Set(Object.keys(currencies)), expiresAt: now() + CATALOG_TTL_MS };
      }
      return catalog.codes;
    },
  };
}
