/**
 * UC-1 showHelp — команда /start (/help): приветствие и примеры команд.
 * Бизнес-правил нет; юзкейс есть, чтобы у каждой команды был свой.
 */
import { startPresenter } from '../presentation/telegram/presenters/startPresenter.ts';
import { type Reply, textReply } from './reply.ts';

export type ShowHelp = (input?: { firstName?: string }) => Promise<Reply>;

export function createShowHelp(): ShowHelp {
  return async function showHelp({ firstName } = {}) {
    return textReply(startPresenter.greeting(firstName));
  };
}
