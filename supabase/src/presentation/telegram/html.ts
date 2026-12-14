/**
 * Экранирование для parse_mode: HTML. Любые данные извне (ввод пользователя,
 * ответы API) presenter пропускает через escapeHtml.
 */
export function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}
