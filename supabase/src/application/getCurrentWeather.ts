/**
 * UC-2 getCurrentWeather — команда /weather <город>.
 * Правила: город не пустой, не длиннее 100 символов.
 */
import { ErrorCode, ValidationError } from '../shared/errors.ts';
import type { Logger } from '../shared/logger.ts';
import type { Weather } from '../shared/models.ts';
import { weatherPresenter } from '../presentation/telegram/presenters/weatherPresenter.ts';
import { presentErrors, type Reply, textReply } from './reply.ts';

const MAX_CITY_LENGTH = 100;

export interface WeatherClient {
  getCurrent(city: string): Promise<Weather>;
}

export type GetCurrentWeather = (input: { city?: string }) => Promise<Reply>;

export function createGetCurrentWeather({ weatherClient, logger }: { weatherClient: WeatherClient; logger: Pick<Logger, 'warn'> }): GetCurrentWeather {
  return function getCurrentWeather({ city = '' }) {
    return presentErrors(
      async () => {
        if (!city) throw new ValidationError(ErrorCode.CITY_REQUIRED);
        if (city.length > MAX_CITY_LENGTH) throw new ValidationError(ErrorCode.CITY_TOO_LONG);
        return textReply(weatherPresenter.weather(await weatherClient.getCurrent(city)));
      },
      weatherPresenter,
      logger,
    );
  };
}
