# 01-bot на Supabase

Telegram-бот [@ask_me_something_funny_bot](https://t.me/ask_me_something_funny_bot): погода ([WeatherAPI.com](https://www.weatherapi.com/)),
конвертация валют ([Frankfurter](https://frankfurter.dev/)), шутки ([JokeAPI](https://v2.jokeapi.dev/)) и фото собак ([Dog CEO](https://dog.ceo/dog-api/)).

Работает на **Supabase Edge Functions**: Telegram присылает обновления в функцию `telegram-webhook`,
она проверяет секрет и передаёт Update общему коду бота в `supabase/src`. До week 3 бот работал на Render (Node.js + Hono).

- Правила проекта (слои, presenter'ы, функции, секреты, как добавить команду) — [AGENTS.md](AGENTS.md)
- Документация — [docs](docs/README.md): ТЗ и спецификации, контракт API админки, юзкейсы, C4, deployment и ER (Mermaid + SVG)
- Админка (история переписки) — отдельный фронтенд в репозитории `bot-frontend` (React + Vite, Render Static Site).
  Её API в этом репозитории описан [контрактом](docs/api/admin-api.md); функций `admin-chats` / `admin-messages` ещё нет

## Команды бота

| Команда | Пример |
|---|---|
| `/start` | список возможностей |
| `/weather <город>` | `/weather Санкт-Петербург` |
| `/convert <сумма> <из> [в]` | `/convert 100 USD EUR`, `/convert 50 EUR` (к нескольким популярным), `/convert` — список валют |
| `/joke [категория]` | `/joke`, `/joke programming` (Misc, Programming, Pun, Spooky, Christmas…) |
| `/dog` | случайное фото собаки |

Frankfurter берёт курсы ЕЦБ: обновляются раз в рабочий день, **RUB не поддерживается**.

## Устройство

```
supabase/
  config.toml                 четыре функции, verify_jwt = false у каждой
  functions/
    telegram-webhook/index.ts POST от Telegram → проверка X-Telegram-Bot-Api-Secret-Token → общий код
    set-webhook/index.ts      регистрирует webhook на адрес telegram-webhook (повторный вызов безопасен)
    health/index.ts           GET → 200 {"status":"ok"}
    messages/index.ts         чтение и запись таблицы telegram_messages (supabase-js → PostgREST)
    _shared/                  HTTP-обработчики функций (тестируются без Deno)
    .env.example              шаблон секретов
  src/                        общий код бота (TypeScript, без зависимостей)
    bot.ts                    composition root бота: собирает слои
    messageService.ts         composition root функции messages: юзкейсы UC-7, UC-8 + адаптер Postgres
    config.ts                 конфигурация из окружения
    presentation/telegram/    маршрутизация команд, разбор аргументов, presenter'ы (тексты)
    application/              юзкейсы UC-1…UC-8
    adapters/                 клиенты WeatherAPI, Frankfurter, JokeAPI, Dog CEO, Telegram; messageSupabaseClient (база)
    shared/                   ошибки, логгер с маскировкой секретов, модели
  migrations/                 SQL-миграции базы (таблицы telegram_messages и message_log)
  tests/                      node:test, включая architecture.test.ts (правило слоёв)
docs/                         ТЗ, спецификации, контракт API админки (docs/api), юзкейсы, C4, ER
scripts/render-diagrams.ts    рендер Mermaid → SVG
```

| Адрес | Что |
|---|---|
| `https://<project-ref>.supabase.co/functions/v1/telegram-webhook` | webhook Telegram |
| `https://<project-ref>.supabase.co/functions/v1/set-webhook` | регистрация webhook (POST + `Authorization: Bearer <WEBHOOK_SECRET>`) |
| `https://<project-ref>.supabase.co/functions/v1/health` | `200 {"status":"ok"}` |
| `https://<project-ref>.supabase.co/functions/v1/messages` | UC-7, UC-8: запись и чтение `telegram_messages` (`Authorization: Bearer <WEBHOOK_SECRET>`) |
| `…/functions/v1/admin-chats`, `…/admin-messages` | *план* — API админки по [контракту](docs/api/admin-api.md), CORS для сайта на Render |

## Что нужно

- [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started) ≥ 2 и аккаунт Supabase
- Node.js ≥ 23.6 — только для тестов (`npm test`); npm-зависимостей нет
- Для локальной разработки: [Docker Desktop](https://www.docker.com/products/docker-desktop/), [Deno](https://deno.com) 2,
  [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (`brew install cloudflared`)
  и отдельный dev-бот от @BotFather

## Развёртывание с нуля

Все команды — из корня репозитория.

**1. CLI и вход**

```bash
brew install supabase/tap/supabase
```

```bash
supabase login
```

**2. Проект.** Создайте проект в [Dashboard](https://supabase.com/dashboard) (New project; регион поближе, например
Central EU (Frankfurt)). Project ref — часть адреса `https://<project-ref>.supabase.co`, он есть в Project Settings → General.
Привяжите репозиторий к проекту (пароль базы можно не вводить — Enter: боту база не нужна):

```bash
supabase link --project-ref <project-ref>
```

**3. Секреты.** Скопируйте шаблон и заполните значения (токен от @BotFather, ключ WeatherAPI, секрет webhook):

```bash
cp supabase/functions/.env.example supabase/functions/.env && chmod 600 supabase/functions/.env
```

Сгенерировать `WEBHOOK_SECRET`:

```bash
openssl rand -base64 48 | tr -d "=+/\n" | cut -c1-48
```

Отправьте секреты в проект (в репозиторий они не попадают — файл в `.gitignore`):

```bash
supabase secrets set --env-file supabase/functions/.env
```

```bash
supabase secrets list
```

`secrets list` показывает только имена и хеши значений. `SUPABASE_URL` и `SUPABASE_SERVICE_ROLE_KEY` задавать не нужно — Supabase передаёт их функциям сам.

Таблица `telegram_messages` для функции `messages` — миграция в `supabase/migrations/`. Локально её применяет
`supabase migration up --local`, в облачный проект — `supabase db push`.

**4. Деплой** всех функций из `config.toml` (сборка на стороне Supabase, Docker не нужен):

```bash
npm run deploy
```

Проверка — бот работает на Supabase:

```bash
curl -i https://<project-ref>.supabase.co/functions/v1/health
```

**5. Webhook.** Зарегистрировать webhook на адрес Supabase (безопасно вызывать повторно):

```bash
curl -sS -X POST https://<project-ref>.supabase.co/functions/v1/set-webhook -H "Authorization: Bearer $(grep '^WEBHOOK_SECRET=' supabase/functions/.env | cut -d= -f2-)"
```

Ответ: `{"ok":true,"url":"https://<project-ref>.supabase.co/functions/v1/telegram-webhook","previous_url":"…","changed":…}`.
Что знает Telegram (адрес, очередь, последняя ошибка):

```bash
curl -sS "https://api.telegram.org/bot$(grep '^TELEGRAM_TOKEN=' supabase/functions/.env | cut -d= -f2-)/getWebhookInfo"
```

Смена секрета: новое значение в `supabase/functions/.env` → `supabase secrets set --env-file …` → снова `set-webhook`.

## Разработка

```bash
npm test
```

### Локальный запуск (Docker)

1. Создайте второго бота в @BotFather (`/newbot`) — он будет **dev-ботом**. Основного бота локально не используем:
   у бота один webhook, и локальный запуск перенаправил бы его на ноутбук.
2. Заполните переменные dev-бота:

   ```bash
   cp supabase/functions/.env.example supabase/functions/.env.local
   ```

   `TELEGRAM_TOKEN` — токен dev-бота, `WEATHER_API_KEY` — можно тот же, `WEBHOOK_SECRET` — новый (команда в `.env.example`).
3. Запустите Docker Desktop и всё остальное одной командой:

   ```bash
   deno task dev:start
   ```

   Поднимается минимальный стек Supabase (Postgres + Kong), открывается туннель cloudflared, webhook dev-бота
   регистрируется на адрес туннеля (только если адрес изменился), функции запускаются с hot reload.
4. Напишите dev-боту — ответ придёт из локального стека, запросы видны в терминале.

Ctrl+C останавливает функции (стек и туннель остаются, повторный запуск быстрый). Остановить всё — `deno task dev:stop`.
Все задачи с описаниями — `deno task`; схема — [deployment: машина разработчика](docs/diagrams/c4/4-1-deployment-local.md).

Если Telegram ответил `Failed to resolve host`: новое имя туннеля появляется в DNS примерно через минуту —
повторите `deno task dev:webhook`.

После проверки локально — `npm run deploy`. Логи функций — Dashboard → Edge Functions → функция → Logs.
Проверка «сервис недоступен» в проде: `supabase secrets set JOKE_API_URL=https://example.invalid`,
после проверки — `supabase secrets unset JOKE_API_URL` (секреты подхватываются без передеплоя).

## Ручная проверка

Сообщение боту в личке → ожидаемый ответ. Статусы: ✅ проверено · ⏳ ещё не проверено.

| # | Сообщение | Ожидаемый ответ | ТЗ | Статус |
|---|---|---|---|---|
| 1 | `/start` | 👋 Привет, <имя>! Я умею конвертировать валюты, показывать погоду, шутить и присылать фото собак. + 4 примера | 04-dog FR-3, AC-7; 03-joke AC-9 | ✅ |
| 2 | `привет` | «Рад буду помочь, выбери команду:» и список `/start`, `/convert`, `/weather`, `/joke`, `/dog` | 03-joke AC-10, 04-dog AC-8 | ✅ |
| 3 | `/weather Минск` | 📍 Минск…, местное время, температура, влажность, ветер, давление | UC-2; 03-joke AC-11 | ✅ |
| 4 | `/weather` | ⚠️ Укажи город, например: /weather Москва | UC-2 | ⏳ |
| 5 | `/weather Qwertyuiopasdf` | ⚠️ Город «Qwertyuiopasdf» не найден. | UC-2 | ⏳ |
| 6 | `/convert 100 USD EUR` | 💱 100 USD = **… EUR** (курс), «Курс ЕЦБ на <дата>» | UC-3 | ✅ |
| 7 | `/convert 10,5 usd в gbp` | 💱 10,5 USD = **… GBP** — запятая и `в` понимаются | UC-3 | ⏳ |
| 8 | `/convert 100 RUB` | ⚠️ Валюта RUB не поддерживается. Отправь /convert без аргументов — покажу список. | UC-3 | ⏳ |
| 9 | `/convert -5 USD` | ⚠️ Сумма должна быть положительным числом… | UC-3 | ⏳ |
| 10 | `/convert` | Формат команды и «Поддерживаемые валюты: …» | UC-4 | ⏳ |
| 11 | `/joke` | 😄 шутка на английском (любая категория) | 03-joke AC-1 | ⏳ |
| 12 | `/joke programming` | 😄 шутка из Programming; у двухчастной — завязка, пустая строка, развязка | AC-2, AC-4 | ✅ |
| 13 | `/Joke@<имя_бота> PROGRAMMING` в группе | шутка из Programming — регистр и упоминание бота не мешают | AC-3 | ⏳ |
| 14 | `/joke foo` | ❌ Не нашёл шуток в категории «foo». + подсказка формата | AC-6 | ✅ |
| 15 | `/joke programming please` | 🤔 Не понял запрос. + подсказка формата | AC-7 | ⏳ |
| 16 | `/joke` при `JOKE_API_URL=https://example.invalid` | ⚠️ Сервис шуток сейчас недоступен, попробуй позже. | AC-8 | ⏳ |
| 17 | `/dog` | фото собаки картинкой, без подписи | 04-dog AC-1 | ✅ |
| 18 | `/dog` ещё раз | другое фото | AC-2 | ⏳ |
| 19 | `/dog пожалуйста` | фото — слова игнорируются | AC-4 | ⏳ |
| 20 | `/Dog@<имя_бота>` в группе | фото собаки | AC-3 | ⏳ |
| 21 | `привет` в группе | бот молчит (решение D-8 в AGENTS.md) | D-8 | ⏳ |
| 22 | `/dog` при `DOG_API_URL=https://example.invalid` | ⚠️ Сервис с фото собак сейчас недоступен, попробуй позже. | AC-5 | ⏳ |
| 23 | Telegram не скачал картинку | ⚠️ Не получилось отправить фото, попробуй ещё раз. — вручную не воспроизвести, проверено тестом `supabase/tests/joke-dog.test.ts` | AC-6 | ✅ тест |
| 24 | `GET …/functions/v1/health` | `200 {"status":"ok"}` | деплой | ✅ |
| 25 | `POST …/functions/v1/telegram-webhook` без секрета | `401` | AGENTS.md | ✅ |
| 26 | `POST …/functions/v1/set-webhook` без `Authorization` | `401 {"ok":false,"error":"unauthorized"}` | AGENTS.md | ✅ |
| 27 | `getWebhookInfo` | `url` — адрес Supabase, `last_error_message` пустой | деплой | ✅ |
| 28 | `POST …/functions/v1/messages` без `Authorization` | `401 {"error":"unauthorized"}` | 05-messages AC-1 | ✅ локально |
| 29 | `POST …/functions/v1/messages` с сообщением | `201 {"created":true,…}`, строка в `telegram_messages` | AC-2 | ✅ локально |
| 30 | тот же `POST` ещё раз | `200 {"created":false,…}` | AC-3 | ✅ локально |
| 31 | `GET …/functions/v1/messages?chat_id=…` | `200 {"messages":[…]}`, новые сначала | AC-4 | ✅ локально |
| 32 | `GET …?chat_id=…&limit=500` | `400`, `field: "limit"` | AC-5 | ✅ локально |
| 33 | `POST` с `text` длиннее 4096 | `400`, `field: "text"` | AC-6 | ✅ локально |

## Функция messages (Postgres через supabase-js)

Читает и пишет таблицу `public.telegram_messages`. Доступ — `Authorization: Bearer <WEBHOOK_SECRET>`.
ТЗ — [docs/specs/05-messages.md](docs/specs/05-messages.md), компоненты — [C4 3.7](docs/diagrams/c4/3-7-components-messages.md).
Локально адрес — `http://127.0.0.1:54321/functions/v1/messages` (после `deno task dev:functions`).
В базу функция ходит через SDK `supabase-js` и PostgREST; локальный стек запускает PostgREST сам (`deno task dev:stack:start`).
После изменения таблицы перегенерируйте типы схемы и проверьте код:

```bash
supabase gen types typescript --local > supabase/src/shared/database.types.ts
```

```bash
npm run check
```

```bash
curl -X POST https://<project-ref>.supabase.co/functions/v1/messages \
  -H "Authorization: Bearer $WEBHOOK_SECRET" -H "content-type: application/json" \
  -d '{"chat_id":123,"message_id":1,"username":"ivan","first_name":"Иван","last_name":"Петров","text":"Привет","sent_at":1766300000}'
```

```bash
curl "https://<project-ref>.supabase.co/functions/v1/messages?chat_id=123&limit=20" \
  -H "Authorization: Bearer $WEBHOOK_SECRET"
```

`sent_at` — Unix-время в секундах (как `date` у Telegram) или строка ISO 8601. Повторный POST того же
`(chat_id, message_id)` ничего не перезаписывает и отвечает `200 {"created":false}`.
