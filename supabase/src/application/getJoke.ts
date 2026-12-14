/**
 * UC-5 getJoke — команда /joke [категория].
 * Правила:
 *   - без категории — шутка из любой (Any);
 *   - категория — только латинские буквы (до 20): она попадает в путь URL JokeAPI,
 *     поэтому всё остальное отсекаем здесь, не обращаясь к сервису;
 *   - список категорий не храним: регистр и допустимость проверяет JokeAPI.
 * «Не больше одного слова» проверяет разбор команды в presentation.
 */
import { ErrorCode, NotFoundError } from '../shared/errors.ts';
import type { Logger } from '../shared/logger.ts';
import type { Joke } from '../shared/models.ts';
import { jokePresenter } from '../presentation/telegram/presenters/jokePresenter.ts';
import { presentErrors, type Reply, textReply } from './reply.ts';

const CATEGORY_RE = /^[A-Za-z]{1,20}$/;
const MAX_SHOWN = 40;

export interface JokeClient {
  getRandom(category: string): Promise<Joke>;
}

export type GetJoke = (input?: { category?: string | null }) => Promise<Reply>;

export function createGetJoke({ jokeClient, logger }: { jokeClient: JokeClient; logger: Pick<Logger, 'warn'> }): GetJoke {
  return function getJoke({ category } = {}) {
    return presentErrors(
      async () => {
        const name = category || 'Any';
        if (!CATEGORY_RE.test(name)) {
          const shown = name.length > MAX_SHOWN ? `${name.slice(0, MAX_SHOWN)}…` : name;
          throw new NotFoundError(ErrorCode.JOKE_NOT_FOUND, { data: { category: shown } });
        }
        return textReply(jokePresenter.joke(await jokeClient.getRandom(name)));
      },
      jokePresenter,
      logger,
    );
  };
}
