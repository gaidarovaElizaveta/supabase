/**
 * UC-4 listCurrencies — команда /convert без аргументов: формат команды и коды валют.
 */
import type { Logger } from '../shared/logger.ts';
import { convertPresenter } from '../presentation/telegram/presenters/convertPresenter.ts';
import type { CurrencyCatalog } from './currencyCatalog.ts';
import { presentErrors, type Reply, textReply } from './reply.ts';

export type ListCurrencies = () => Promise<Reply>;

export function createListCurrencies({ catalog, logger }: { catalog: CurrencyCatalog; logger: Pick<Logger, 'warn'> }): ListCurrencies {
  return function listCurrencies() {
    return presentErrors(
      async () => textReply(convertPresenter.currencyList([...(await catalog.supportedCodes())].sort())),
      convertPresenter,
      logger,
    );
  };
}
