/**
 * Presenter команды /joke — UC-5. Только возвращает строки (parse_mode: HTML).
 */
import { type AppError, ErrorCode } from '../../../shared/errors.ts';
import type { Joke } from '../../../shared/models.ts';
import { escapeHtml } from '../html.ts';

const FORMAT_HINT = ['Формат: /joke или /joke &lt;категория&gt;', 'Например: /joke programming'].join('\n');

export const jokePresenter = {
  /** Одна часть — текст; две — завязка, пустая строка, развязка. Текст не переводим. */
  joke(joke: Joke): string {
    return `😄 ${joke.parts.map(escapeHtml).join('\n\n')}`;
  },

  /** Лишние слова после категории (ТЗ 03-joke, FR-2.5). */
  badRequest(): string {
    return `🤔 Не понял запрос.\n${FORMAT_HINT}`;
  },

  error(err: AppError): string {
    if (err.code === ErrorCode.JOKE_NOT_FOUND) {
      return `❌ Не нашёл шуток в категории «${escapeHtml(err.data.category)}».\n${FORMAT_HINT}`;
    }
    return '⚠️ Сервис шуток сейчас недоступен, попробуй позже.';
  },
};
