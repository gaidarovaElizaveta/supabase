/**
 * Edge Function set-webhook — регистрирует webhook в Telegram на адрес telegram-webhook.
 *
 *   curl -X POST https://<ref>.supabase.co/functions/v1/set-webhook \
 *        -H "Authorization: Bearer $WEBHOOK_SECRET"
 *
 * verify_jwt = false (config.toml): доступ проверяется по WEBHOOK_SECRET. Повторный вызов безопасен.
 */
import { createBot } from '../../src/bot.ts';
import { webhookUrl } from '../../src/config.ts';
import { logger } from '../../src/shared/logger.ts';
import { withConfig } from '../_shared/http.ts';
import { createSetWebhookHandler } from '../_shared/setWebhook.ts';

Deno.serve(
  withConfig(Deno.env.toObject(), (config) =>
    createSetWebhookHandler({
      secret: config.webhookSecret,
      url: () => webhookUrl(config),
      register: createBot(config, logger).registerWebhook,
      logger,
    })),
);
