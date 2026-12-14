/**
 * Маршрутизация (presentation): Update от Telegram → разбор команды → юзкейс → отправка ответа.
 * HTTP здесь нет: запрос разбирает Edge Function telegram-webhook и передаёт сюда готовый Update.
 * Тексты контроллер не собирает: их готовят presenter'ы (через юзкейсы или напрямую для ответов вне юзкейсов).
 */
import type { Logger } from '../../shared/logger.ts';
import type { Reply } from '../../application/reply.ts';
import type { ShowHelp } from '../../application/showHelp.ts';
import type { GetCurrentWeather } from '../../application/getCurrentWeather.ts';
import type { ConvertCurrency } from '../../application/convertCurrency.ts';
import type { ListCurrencies } from '../../application/listCurrencies.ts';
import type { GetJoke } from '../../application/getJoke.ts';
import type { GetRandomDogPhoto } from '../../application/getRandomDogPhoto.ts';
import { type ParsedCommand, parseCommand, parseConvertArgs } from './parseCommand.ts';
import type { TelegramMessage, TelegramUpdate } from './types.ts';
import { defaultPresenter } from './presenters/defaultPresenter.ts';
import { dogPresenter } from './presenters/dogPresenter.ts';
import { jokePresenter } from './presenters/jokePresenter.ts';

// Список для меню команд в Telegram (setMyCommands).
export const BOT_COMMANDS = [
  { command: 'start', description: 'Что умеет бот' },
  { command: 'weather', description: 'Погода: /weather Минск' },
  { command: 'convert', description: 'Валюты: /convert 100 USD EUR' },
  { command: 'joke', description: 'Шутка: /joke programming' },
  { command: 'dog', description: 'Случайное фото собаки' },
];

export interface UseCases {
  showHelp: ShowHelp;
  getCurrentWeather: GetCurrentWeather;
  convertCurrency: ConvertCurrency;
  listCurrencies: ListCurrencies;
  getJoke: GetJoke;
  getRandomDogPhoto: GetRandomDogPhoto;
}

/** Исходящие вызовы Telegram, которые нужны контроллеру. */
export interface TelegramSender {
  sendMessage(chatId: number, text: string, extra?: Record<string, unknown>): Promise<unknown>;
  sendPhoto(chatId: number, photoUrl: string, extra?: Record<string, unknown>): Promise<unknown>;
}

export type HandleUpdate = (update: TelegramUpdate) => Promise<void>;

/**
 * Команда → юзкейс:
 *
 *   /start, /help              → UC-1 showHelp
 *   /weather <город>           → UC-2 getCurrentWeather
 *   /convert <сумма> <из> [в]  → UC-3 convertCurrency
 *   /convert                   → UC-4 listCurrencies
 *   /joke [категория]          → UC-5 getJoke
 *   /dog                       → UC-6 getRandomDogPhoto
 *
 * Юзкейс возвращает Reply ({ text } или { photo }), см. application/reply.ts.
 */
export function createCommandController({ telegram, useCases, logger, getBotUsername = async () => null }: {
  telegram: TelegramSender;
  useCases: UseCases;
  logger: Logger;
  /** Имя бота — нужно, только чтобы в группе отличить «/cmd@наш_бот» от команд других ботов. */
  getBotUsername?: () => Promise<string | null>;
}): HandleUpdate {
  const { showHelp, getCurrentWeather, convertCurrency, listCurrencies, getJoke, getRandomDogPhoto } = useCases;

  // Роутинг команд: команда → разбор аргументов и вызов юзкейса.
  const routes: Record<string, (cmd: ParsedCommand, message: TelegramMessage) => Promise<Reply> | Reply> = {
    start: (_cmd, message) => showHelp({ firstName: message.from?.first_name }),
    help: (_cmd, message) => showHelp({ firstName: message.from?.first_name }),
    weather: ({ args }) => getCurrentWeather({ city: args.join(' ') }),
    convert: ({ args }) => (args.length === 0 ? listCurrencies() : convertCurrency(parseConvertArgs(args))),
    // Категория — одно слово; лишние слова — неверный формат (ТЗ 03-joke, FR-2.5).
    joke: ({ args }) => (args.length > 1 ? { text: jokePresenter.badRequest() } : getJoke({ category: args[0] })),
    // Слова после /dog игнорируются (ТЗ 04-dog, AC-4).
    dog: () => getRandomDogPhoto(),
  };

  return async function handleUpdate(update) {
    const message = update.message;
    if (!message?.chat) return;

    const cmd = message.text ? parseCommand(message.text) : null;
    // В группах реагируем только на команды, адресованные нам.
    if (cmd?.mention) {
      const botUsername = await getBotUsername();
      if (botUsername && cmd.mention.toLowerCase() !== botUsername.toLowerCase()) return;
    }

    const route = cmd && Object.hasOwn(routes, cmd.command) ? routes[cmd.command] : null;
    if (!cmd || !route) {
      // В группе молчим: чужие команды и сообщения адресованы не нам.
      if (message.chat.type === 'private') await sendText(message, defaultPresenter.commandList());
      return;
    }

    let reply: Reply;
    try {
      reply = await route(cmd, message);
    } catch (err) {
      logger.error(`Ошибка в /${cmd.command}:`, err);
      reply = { text: defaultPresenter.unexpectedError() };
    }

    if ('photo' in reply) await sendPhoto(message, reply.photo);
    else await sendText(message, reply.text);
    logger.info(`/${cmd.command} chat=${message.chat.id}`);
  };

  function replyParameters(message: TelegramMessage) {
    return { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } };
  }

  function sendText(message: TelegramMessage, text: string) {
    return telegram.sendMessage(message.chat.id, text, replyParameters(message));
  }

  // Telegram сам скачивает картинку по URL; если не смог — сообщаем текстом.
  async function sendPhoto(message: TelegramMessage, photoUrl: string) {
    try {
      await telegram.sendPhoto(message.chat.id, photoUrl, replyParameters(message));
    } catch (err) {
      logger.warn('sendPhoto не удался:', err);
      await sendText(message, dogPresenter.sendFailed());
    }
  }
}
