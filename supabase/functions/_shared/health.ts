/**
 * Обработчик Edge Function health: «бот запущен на Supabase».
 * Без секретов, без конфигурации и без обращений к внешним сервисам.
 */
import { json, methodNotAllowed } from './http.ts';

export function health(req: Request): Response {
  if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed('GET, HEAD');
  return json({ status: 'ok' });
}
