/**
 * UC-6 getRandomDogPhoto — команда /dog (аргументы игнорируются).
 * Правило: в чат уходит только https-ссылка на картинку Dog CEO (images.dog.ceo).
 * Если ответ сервиса подменён, чужая ссылка в чат не попадёт.
 * Отправку фото (sendPhoto) и её ошибку обрабатывает presentation.
 */
import { ErrorCode, ExternalServiceError } from '../shared/errors.ts';
import type { Logger } from '../shared/logger.ts';
import { dogPresenter } from '../presentation/telegram/presenters/dogPresenter.ts';
import { photoReply, presentErrors, type Reply } from './reply.ts';

const ALLOWED_HOST = 'images.dog.ceo';

export interface DogClient {
  getRandomImage(): Promise<string>;
}

export type GetRandomDogPhoto = () => Promise<Reply>;

function checkUrl(raw: string): string {
  let url: URL | null = null;
  try {
    url = new URL(raw);
  } catch {
    // ниже — ошибка
  }
  if (url?.protocol !== 'https:' || url.hostname !== ALLOWED_HOST) {
    throw new ExternalServiceError(ErrorCode.DOG_UNAVAILABLE, {
      details: `Dog CEO: недопустимая ссылка ${String(raw).slice(0, 200)}`,
    });
  }
  return url.href;
}

export function createGetRandomDogPhoto({ dogClient, logger }: { dogClient: DogClient; logger: Pick<Logger, 'warn'> }): GetRandomDogPhoto {
  return function getRandomDogPhoto() {
    return presentErrors(async () => photoReply(checkUrl(await dogClient.getRandomImage())), dogPresenter, logger);
  };
}
