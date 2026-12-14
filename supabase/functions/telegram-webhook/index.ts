/**
 * Edge Function telegram-webhook — сюда Telegram присылает обновления (POST).
 * verify_jwt = false (config.toml): Telegram не умеет присылать JWT, подлинность проверяет
 * заголовок X-Telegram-Bot-Api-Secret-Token.
 */
import { createBot } from '../../src/bot.ts';
import { logger } from '../../src/shared/logger.ts';
import { withConfig } from '../_shared/http.ts';
import { createTelegramWebhookHandler } from '../_shared/telegramWebhook.ts';

Deno.serve(
  withConfig(Deno.env.toObject(), (config) =>
    createTelegramWebhookHandler({
      secret: config.webhookSecret,
      handleUpdate: createBot(config, logger).handleUpdate,
      logger,
      maxBodyBytes: config.maxBodyBytes,
    })),
);
