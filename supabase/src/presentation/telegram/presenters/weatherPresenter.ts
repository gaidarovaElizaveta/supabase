/**
 * Presenter команды /weather — UC-2. Только возвращает строки (parse_mode: HTML).
 */
import { type AppError, ErrorCode } from '../../../shared/errors.ts';
import type { Weather } from '../../../shared/models.ts';
import { escapeHtml } from '../html.ts';
import { formatNumber, signed } from './numbers.ts';

export const weatherPresenter = {
  weather(w: Weather): string {
    const place = [w.city, w.region, w.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
    return [
      `📍 <b>${escapeHtml(place.join(', '))}</b>`,
      `🕒 Местное время: ${escapeHtml(w.localTime)}`,
      '',
      `🌡 ${signed(w.temperatureC)} °C, ощущается как ${signed(w.feelsLikeC)} °C`,
      `☁️ ${escapeHtml(w.condition)}`,
      `💧 Влажность: ${formatNumber(w.humidity, 0)}%`,
      `💨 Ветер: ${formatNumber(w.windKph / 3.6, 1)} м/с`,
      `🧭 Давление: ${formatNumber(w.pressureMb * 0.750062, 0)} мм рт. ст.`,
    ].join('\n');
  },

  error(err: AppError): string {
    switch (err.code) {
      case ErrorCode.CITY_REQUIRED:
        return '⚠️ Укажи город, например: /weather Москва';
      case ErrorCode.CITY_TOO_LONG:
        return '⚠️ Слишком длинное название города.';
      case ErrorCode.CITY_NOT_FOUND:
        return `⚠️ Город «${escapeHtml(err.data.city)}» не найден.`;
      default:
        return '⚠️ Сервис погоды сейчас недоступен, попробуй позже.';
    }
  },
};
