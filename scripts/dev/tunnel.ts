/**
 * Туннель: даёт Telegram публичный https-адрес, который ведёт на локальный Kong (порт 54321).
 *
 * Используется «быстрый туннель» cloudflared: без аккаунта, адрес вида
 * https://<случайные-слова>.trycloudflare.com. Адрес новый при каждом запуске cloudflared,
 * поэтому туннель живёт в фоне между запусками dev:start — пока он открыт, адрес тот же
 * и webhook перерегистрировать не нужно.
 *
 *   deno task dev:tunnel   — открыть (или переиспользовать) и напечатать адрес
 */
import { API_URL, capture, fail, log, readState, STATE_DIR } from './lib.ts';

const PID_FILE = `${STATE_DIR}/tunnel.pid`;
const URL_FILE = `${STATE_DIR}/tunnel.url`;
const LOG_FILE = `${STATE_DIR}/tunnel.log`;
const URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;

/** PID процесса туннеля из .dev/, если этот процесс ещё жив и это действительно cloudflared. */
export async function runningTunnelPid(): Promise<number | null> {
  const pid = Number(await readState('tunnel.pid'));
  if (!pid) return null;
  const command = await capture('ps', ['-p', String(pid), '-o', 'comm=']);
  return command?.includes('cloudflared') ? pid : null;
}

/** Возвращает адрес туннеля: открытого раньше или только что запущенного. */
export async function ensureTunnel(): Promise<string> {
  const savedUrl = await readState('tunnel.url');
  if (savedUrl && (await runningTunnelPid())) {
    log.ok(`туннель уже открыт: ${savedUrl}`);
    return savedUrl;
  }

  if (!(await capture('cloudflared', ['--version']))) {
    fail('Не найден cloudflared', 'Установите: brew install cloudflared');
  }

  await Deno.mkdir(STATE_DIR, { recursive: true });
  await Deno.writeTextFile(LOG_FILE, '');

  // detached: true — отдельная группа процессов, поэтому Ctrl+C в терминале dev:start
  // туннель не задевает, и он живёт дальше. sh нужен только чтобы направить вывод в лог;
  // exec заменяет sh на cloudflared, так что PID процесса — это PID самого cloudflared.
  const child = new Deno.Command('sh', {
    args: ['-c', `exec cloudflared tunnel --no-autoupdate --url ${API_URL} > ${LOG_FILE} 2>&1`],
    stdin: 'null',
    stdout: 'null',
    stderr: 'null',
    detached: true,
  }).spawn();
  child.unref(); // не ждать завершения туннеля: dev:start идёт дальше
  await Deno.writeTextFile(PID_FILE, String(child.pid));

  // cloudflared печатает выданный адрес в лог через несколько секунд после старта.
  for (let i = 0; i < 60; i++) {
    const output = await Deno.readTextFile(LOG_FILE);
    const url = output.match(URL_PATTERN)?.[0];
    if (url) {
      await Deno.writeTextFile(URL_FILE, url);
      log.ok(`туннель открыт: ${url}`);
      return url;
    }
    // cloudflared завершился, не выдав адрес: например, 429 — Cloudflare временно
    // ограничил выдачу быстрых туннелей. Обычно помогает повтор через несколько секунд.
    if (!(await runningTunnelPid())) {
      const reason = output.trim().split('\n').at(-1) ?? '';
      fail(`cloudflared завершился: ${reason}`, 'Повторите через несколько секунд: deno task dev:start');
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  fail('cloudflared не выдал адрес за 30 секунд', `Подробности в ${LOG_FILE}`);
}

/** Останавливает фоновый туннель и забывает его адрес. */
export async function stopTunnel(): Promise<void> {
  const pid = await runningTunnelPid();
  if (pid) {
    Deno.kill(pid, 'SIGTERM');
    log.ok(`туннель остановлен (PID ${pid})`);
  } else {
    log.info('туннель не был запущен');
  }
  await Deno.remove(PID_FILE).catch(() => {});
  await Deno.remove(URL_FILE).catch(() => {});
}

if (import.meta.main) {
  log.step('Туннель');
  console.log(await ensureTunnel());
}
