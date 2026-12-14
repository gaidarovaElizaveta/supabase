/**
 * Модели, которые адаптеры отдают юзкейсам, а юзкейсы — presenter'ам.
 * Только типы: их могут использовать все слои, не нарушая правило зависимостей.
 */

/** Текущая погода (уже без формата WeatherAPI). */
export interface Weather {
  city: string;
  region: string;
  country: string;
  /** "2026-12-04 17:00" — местное время города */
  localTime: string;
  temperatureC: number;
  feelsLikeC: number;
  /** "Облачно" */
  condition: string;
  /** % */
  humidity: number;
  windKph: number;
  pressureMb: number;
}

/** Шутка. */
export interface Joke {
  /** "Programming" */
  category: string;
  /** Одна часть — [текст]; две — [завязка, развязка]. */
  parts: string[];
}

/** Результат конвертации (UC-3). */
export interface Conversion {
  amount: number;
  /** ISO 4217, напр. "USD" */
  from: string;
  /** Дата курса ЕЦБ, "2026-12-03"; null — если пересчёт в ту же валюту */
  date: string | null;
  results: { currency: string; rate: number; value: number }[];
}
