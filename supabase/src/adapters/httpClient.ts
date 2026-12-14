/**
 * Общий HTTP-клиент адаптеров: таймаут, разбор JSON, единый тип ошибки.
 * URL намеренно НЕ попадает в текст ошибки — в нём бывают ключи и токены.
 * Только Web API (fetch, URL, AbortSignal): работает и в Deno (Supabase), и в Node (тесты).
 */
export class HttpError extends Error {
  readonly status: number | null;
  /** Тело ответа, если это JSON. */
  readonly data: any;

  constructor(message: string, { status = null, data = null, cause }: { status?: number | null; data?: unknown; cause?: unknown } = {}) {
    super(message, { cause });
    this.name = 'HttpError';
    this.status = status;
    this.data = data;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  timeoutMs?: number;
}

export async function requestJson(url: string | URL, { method = 'GET', body, timeoutMs = 8_000 }: RequestOptions = {}): Promise<any> {
  const host = new URL(url).host;
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const reason = (err as Error)?.name === 'TimeoutError' ? 'timeout' : 'network error';
    throw new HttpError(`${method} ${host}: ${reason}`, { cause: err });
  }

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // не JSON — оставляем data = null
  }

  if (!response.ok) {
    throw new HttpError(`${method} ${host}: HTTP ${response.status}`, { status: response.status, data });
  }
  return data;
}
