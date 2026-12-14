/**
 * Адаптер: Dog CEO (случайные фото собак, без ключа).
 * Документация: https://dog.ceo/dog-api/documentation/random
 */
import { ErrorCode, ExternalServiceError } from '../shared/errors.ts';
import { HttpError, requestJson } from './httpClient.ts';

export function createDogCeoClient({ baseUrl, timeoutMs }: { baseUrl: string; timeoutMs: number }) {
  return {
    /** Адрес картинки, напр. https://images.dog.ceo/breeds/…/x.jpg */
    async getRandomImage(): Promise<string> {
      let dto;
      try {
        dto = await requestJson(new URL(`${baseUrl}/breeds/image/random`), { timeoutMs });
      } catch (err) {
        const apiMessage = err instanceof HttpError ? err.data?.message : undefined;
        throw new ExternalServiceError(ErrorCode.DOG_UNAVAILABLE, {
          cause: err,
          details: `Dog CEO: ${apiMessage ?? (err as Error).message}`,
        });
      }
      if (dto?.status !== 'success' || typeof dto.message !== 'string') {
        throw new ExternalServiceError(ErrorCode.DOG_UNAVAILABLE, { details: 'Dog CEO: неожиданный формат ответа' });
      }
      return dto.message;
    },
  };
}
