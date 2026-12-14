/**
 * Composition root: собирает слои бота. Вызывается Edge Functions (supabase/functions/*).
 *
 *   presentation (маршрутизация, разбор аргументов, presenter'ы)  →  application (юзкейсы)  →  adapters (клиенты API)
 *   + временное исключение: application → presentation/telegram/presenters
 *
 * HTTP здесь нет: запрос разбирают Edge Functions и передают сюда уже готовый Update.
 */
import type { Config } from './config.ts';
import type { Logger } from './shared/logger.ts';

import { createTelegramClient } from './adapters/telegramClient.ts';
import { createWeatherApiClient } from './adapters/weatherApiClient.ts';
import { createFrankfurterClient } from './adapters/frankfurterClient.ts';
import { createJokeApiClient } from './adapters/jokeApiClient.ts';
import { createDogCeoClient } from './adapters/dogCeoClient.ts';

import { createShowHelp } from './application/showHelp.ts';
import { createGetCurrentWeather } from './application/getCurrentWeather.ts';
import { createCurrencyCatalog } from './application/currencyCatalog.ts';
import { createConvertCurrency } from './application/convertCurrency.ts';
import { createListCurrencies } from './application/listCurrencies.ts';
import { createGetJoke } from './application/getJoke.ts';
import { createGetRandomDogPhoto } from './application/getRandomDogPhoto.ts';

import { createCommandController, type HandleUpdate } from './presentation/telegram/commandController.ts';
import { registerWebhook, type WebhookRegistration } from './presentation/telegram/webhookSetup.ts';

export interface Bot {
  handleUpdate: HandleUpdate;
  /** Регистрирует webhook на url с секретом из конфигурации. Повторный вызов безопасен. */
  registerWebhook(url: string): Promise<WebhookRegistration>;
}

export function createBot(config: Config, logger: Logger): Bot {
  const { httpTimeoutMs: timeoutMs } = config;

  // Adapters
  const telegram = createTelegramClient({ token: config.telegramToken, timeoutMs });
  const weatherClient = createWeatherApiClient({ apiKey: config.weatherApiKey, timeoutMs });
  const ratesClient = createFrankfurterClient({ timeoutMs });
  const jokeClient = createJokeApiClient({ baseUrl: config.jokeApiUrl, timeoutMs });
  const dogClient = createDogCeoClient({ baseUrl: config.dogApiUrl, timeoutMs });

  // Application: по юзкейсу на команду
  const catalog = createCurrencyCatalog({ ratesClient });
  const useCases = {
    showHelp: createShowHelp(),                                              // UC-1
    getCurrentWeather: createGetCurrentWeather({ weatherClient, logger }),    // UC-2
    convertCurrency: createConvertCurrency({ ratesClient, catalog, logger }), // UC-3
    listCurrencies: createListCurrencies({ catalog, logger }),               // UC-4
    getJoke: createGetJoke({ jokeClient, logger }),                          // UC-5
    getRandomDogPhoto: createGetRandomDogPhoto({ dogClient, logger }),       // UC-6
  };

  // Имя бота нужно только для команд вида /cmd@bot в группах: спрашиваем getMe лениво,
  // один раз на инстанс функции.
  let botUsername: Promise<string | null> | null = null;
  const getBotUsername = () =>
    (botUsername ??= telegram.getMe().then(
      (me) => me.username,
      (err) => {
        logger.warn('getMe не удался:', err);
        botUsername = null; // попробуем в следующий раз
        return null;
      },
    ));

  return {
    handleUpdate: createCommandController({ telegram, useCases, logger, getBotUsername }),
    registerWebhook: (url) => registerWebhook({ telegram, url, secret: config.webhookSecret }),
  };
}
