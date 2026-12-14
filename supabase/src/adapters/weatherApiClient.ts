/**
 * Адаптер: WeatherAPI.com.
 * Знает формат внешнего API и переводит его в модель Weather.
 * Документация: https://www.weatherapi.com/docs/
 */
import { ErrorCode, ExternalServiceError, NotFoundError } from '../shared/errors.ts';
import type { Weather } from '../shared/models.ts';
import { HttpError, requestJson } from './httpClient.ts';

const BASE_URL = 'https://api.weatherapi.com/v1';

// Коды ошибок WeatherAPI: https://www.weatherapi.com/docs/#intro-error-codes
const LOCATION_NOT_FOUND = 1006;

export function createWeatherApiClient({ apiKey, timeoutMs }: { apiKey: string; timeoutMs: number }) {
  return {
    async getCurrent(query: string): Promise<Weather> {
      const url = new URL(`${BASE_URL}/current.json`);
      url.search = String(new URLSearchParams({ key: apiKey, q: query, lang: 'ru', aqi: 'no' }));

      let dto;
      try {
        dto = await requestJson(url, { timeoutMs });
      } catch (err) {
        const data = err instanceof HttpError ? err.data : null;
        if (data?.error?.code === LOCATION_NOT_FOUND) {
          throw new NotFoundError(ErrorCode.CITY_NOT_FOUND, { data: { city: query }, cause: err });
        }
        throw new ExternalServiceError(ErrorCode.WEATHER_UNAVAILABLE, {
          cause: err,
          details: `WeatherAPI: ${data?.error?.message ?? (err as Error).message}`,
        });
      }

      try {
        return toWeather(dto);
      } catch (err) {
        throw new ExternalServiceError(ErrorCode.WEATHER_UNAVAILABLE, { cause: err, details: 'WeatherAPI: неожиданный формат ответа' });
      }
    },
  };
}

function toWeather({ location, current }: any): Weather {
  return {
    city: location.name,
    region: location.region,
    country: location.country,
    localTime: location.localtime,
    temperatureC: current.temp_c,
    feelsLikeC: current.feelslike_c,
    condition: current.condition?.text ?? '',
    humidity: current.humidity,
    windKph: current.wind_kph,
    pressureMb: current.pressure_mb,
  };
}
