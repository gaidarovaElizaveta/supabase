/**
 * Ответ юзкейса — то, что контроллер отправит в Telegram.
 *   text  — HTML-текст, уже собранный presenter'ом;
 *   photo — https-ссылка на картинку, отправляется через sendPhoto без подписи.
 */
import { AppError, ExternalServiceError } from '../shared/errors.ts';
import type { Logger } from '../shared/logger.ts';

export type Reply = { text: string } | { photo: string };

export const textReply = (text: string): Reply => ({ text });

export const photoReply = (url: string): Reply => ({ photo: url });

/** Presenter, умеющий превращать ожидаемую ошибку в текст. */
export interface ErrorPresenter {
  error(err: AppError): string;
}

/**
 * Выполняет юзкейс и превращает ожидаемые ошибки (AppError) в текст через presenter команды.
 * Сбои внешних сервисов пишутся в лог; непредвиденные ошибки летят дальше, в контроллер.
 */
export async function presentErrors(
  run: () => Promise<Reply>,
  presenter: ErrorPresenter,
  logger: Pick<Logger, 'warn'>,
): Promise<Reply> {
  try {
    return await run();
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    if (err instanceof ExternalServiceError) logger.warn(err);
    return textReply(presenter.error(err));
  }
}
