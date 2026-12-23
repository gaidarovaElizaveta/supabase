/**
 * Общие типы ошибок. Используются всеми слоями.
 *
 * Ошибка несёт `code` (что случилось) и `data` (подробности для ответа, например город).
 * Текста для пользователя здесь нет: его по коду собирает presenter команды.
 * Технические детали остаются в `message` / `cause` и попадают только в логи.
 */
export const ErrorCode = Object.freeze({
  // UC-2 погода
  CITY_REQUIRED: 'CITY_REQUIRED',
  CITY_TOO_LONG: 'CITY_TOO_LONG',
  CITY_NOT_FOUND: 'CITY_NOT_FOUND',
  WEATHER_UNAVAILABLE: 'WEATHER_UNAVAILABLE',
  // UC-3, UC-4 валюты
  AMOUNT_INVALID: 'AMOUNT_INVALID',
  AMOUNT_TOO_LARGE: 'AMOUNT_TOO_LARGE',
  CURRENCY_CODE_INVALID: 'CURRENCY_CODE_INVALID',
  CURRENCY_NOT_SUPPORTED: 'CURRENCY_NOT_SUPPORTED',
  RATES_UNAVAILABLE: 'RATES_UNAVAILABLE',
  // UC-5 шутки
  JOKE_NOT_FOUND: 'JOKE_NOT_FOUND',
  JOKE_UNAVAILABLE: 'JOKE_UNAVAILABLE',
  // UC-6 фото собак
  DOG_UNAVAILABLE: 'DOG_UNAVAILABLE',
  // Сообщения в базе (функция messages): data.field — поле, data.max — предел
  MESSAGE_FIELD_INVALID: 'MESSAGE_FIELD_INVALID',
  DATABASE_UNAVAILABLE: 'DATABASE_UNAVAILABLE',
} as const);

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface AppErrorOptions {
  /** Данные для текста ответа (город, код валюты, категория). */
  data?: Record<string, string>;
  /** Подробности для лога. */
  details?: string;
  cause?: unknown;
}

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly data: Record<string, string>;

  constructor(code: ErrorCode, { data = {}, details, cause }: AppErrorOptions = {}) {
    super(details ? `${code}: ${details}` : code, { cause });
    this.name = new.target.name;
    this.code = code;
    this.data = data;
  }
}

/** Пользователь ввёл некорректные данные. */
export class ValidationError extends AppError {}

/** Запрошенная сущность не найдена (город, валюта, шутки в категории). */
export class NotFoundError extends AppError {}

/** Внешний сервис недоступен или ответил ошибкой. */
export class ExternalServiceError extends AppError {}
