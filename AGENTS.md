# AGENTS.md — правила проекта 01-bot

Telegram-бот на TypeScript, работает на **Supabase Edge Functions** (Deno). Команды: `/start`, `/weather`, `/convert`,
`/joke`, `/dog`. У бота есть **админка** — отдельный фронтенд (React + Vite, Render Static Site) в репозитории
`bot-frontend`; с этим репозиторием её связывает только [контракт API](docs/api/admin-api.md). Этот файл — правила для людей и агентов, которые меняют код. Если правило мешает, сначала
поменяйте его здесь (с причиной), потом код.

## Команды

```bash
npm test               # тесты (Node ≥ 23.6 сам убирает типы TS), включая правило слоёв
npm run check          # проверка типов функций и общего кода: deno check (нужен Deno)
npm run deploy         # supabase functions deploy --use-api — все функции из config.toml
npm run docs:diagrams  # перерисовать SVG из Mermaid в docs/
```

Локальная разработка — через `deno task` (полный список с описаниями: `deno task`), подробнее — «Локальная разработка»:

```bash
deno task dev:start        # одна команда: стек в Docker + туннель + webhook dev-бота + функции с hot reload
deno task dev:stop         # остановить туннель и контейнеры
deno task dev:stack:start  # только минимальный стек Supabase (Postgres + Kong + PostgREST)
deno task dev:stack:stop   # остановить контейнеры Supabase
deno task dev:tunnel       # открыть/переиспользовать туннель cloudflared, вывести адрес
deno task dev:webhook      # webhook dev-бота → туннель, если адрес изменился (--force — всегда)
deno task dev:functions    # supabase functions serve с supabase/functions/.env.local
```

## Где что лежит

```
supabase/
  config.toml            функции и их verify_jwt — источник правды для деплоя
  src/                   общий код: слои ниже + composition root bot.ts (бот), messageService.ts (функция messages), config.ts
  functions/
    telegram-webhook/    POST от Telegram: проверка секрета, разбор запроса → bot.handleUpdate
    set-webhook/         регистрация webhook в Telegram (повторный вызов безопасен)
    health/              GET → 200 {"status":"ok"}
    messages/            чтение и запись public.telegram_messages через supabase-js (PostgREST)
    _shared/             HTTP-обработчики функций; папка с «_» не деплоится как функция
    .env.example         шаблон переменных; .env (прод) и .env.local (dev-бот) — в .gitignore
  migrations/            SQL-миграции базы проекта (supabase migration up / db push): telegram_messages, message_log
  tests/                 node:test
scripts/dev/             скрипты задач dev:* (start, stop, tunnel, webhook)
deno.json                задачи deno task dev:* с описаниями
docs/                    ТЗ, спецификации, юзкейсы, C4, ER (docs/diagrams/data)
docs/api/admin-api.md    контракт API админки — источник правды для функций admin-* и фронтенда bot-frontend
```

## Слои

| Слой | Папка | Что делает | Чего не делает |
|---|---|---|---|
| **Edge Functions** | `supabase/functions/` | Весь HTTP: метод, заголовок `X-Telegram-Bot-Api-Secret-Token`, `Authorization` у `set-webhook` и `messages`, лимит тела, JSON → `Update` / вход юзкейса, код ошибки → HTTP-статус. Чтение окружения (`Deno.env`), создание клиента `supabase-js` | Логики бота и запросов к таблицам нет: вызывают `createBot(…)` / `createMessageService(…)` |
| **Presentation** | `supabase/src/presentation/` | Только маршрутизация «команда → юзкейс» (`commandController.ts`) и разбор аргументов (`parseCommand.ts`), отправка ответа (`sendMessage` / `sendPhoto`), регистрация webhook (`webhookSetup.ts`). **Presenter'ы** (`telegram/presenters/`) — все тексты ответов | Не разбирает HTTP, не ходит во внешние API, не проверяет бизнес-правила |
| **Application** | `supabase/src/application/` | Юзкейсы: один файл = один юзкейс = одна задача пользователя. Бизнес-правила и валидация, вызов адаптеров, вызов presenter'а своей команды | Не знает про Telegram API, HTTP, формат ответов внешних API; сам текст не пишет |
| **Adapters** | `supabase/src/adapters/` | Клиенты внешних API (WeatherAPI, Frankfurter, JokeAPI, Dog CEO, Telegram) и общий `httpClient`; доступ к базе `messageSupabaseClient.ts` (supabase-js). DTO / строка базы → модель, ошибки → `AppError` с кодом | Нет бизнес-логики и текстов для пользователя |
| **Shared** | `supabase/src/shared/` | `errors.ts` (`AppError` + `ErrorCode`), `logger.ts` (маскирует секреты), `models.ts` (типы) | Не импортирует слои |
| Composition root | `supabase/src/bot.ts`, `supabase/src/messageService.ts`, `supabase/src/config.ts` | Сборка слоёв (`createBot`; `createMessageService({ db })` для функции `messages`), конфигурация из объекта окружения (`loadConfig(env)`) | Не читает `Deno.env` сам — окружение передаёт функция |

Юзкейсы:

| UC | Команда | Файл | Presenter |
|---|---|---|---|
| UC-1 showHelp | `/start`, `/help` | `application/showHelp.ts` | `startPresenter` |
| UC-2 getCurrentWeather | `/weather <город>` | `application/getCurrentWeather.ts` | `weatherPresenter` |
| UC-3 convertCurrency | `/convert <сумма> <из> [в]` | `application/convertCurrency.ts` | `convertPresenter` |
| UC-4 listCurrencies | `/convert` | `application/listCurrencies.ts` | `convertPresenter` |
| UC-5 getJoke | `/joke [категория]` | `application/getJoke.ts` | `jokePresenter` |
| UC-6 getRandomDogPhoto | `/dog` | `application/getRandomDogPhoto.ts` | `dogPresenter` |
| UC-7 saveMessage | `POST /messages` | `application/saveMessage.ts` | — (ответ собирает Edge Function) |
| UC-8 listMessages | `GET /messages` | `application/listMessages.ts` | — (ответ собирает Edge Function) |

UC-7 и UC-8 не ходят в Telegram и presenter'ов не используют: возвращают модель (`ChatMessage`) или кидают
`AppError`, а Edge Function переводит их в JSON и HTTP-статус. Так же в будущем должны работать все юзкейсы
(см. «Planned evolution»).

Ответы вне команд (ответ по умолчанию, непредвиденная ошибка) — `defaultPresenter`, его вызывает контроллер.

## Правило зависимостей

```
functions/*  →  src/bot.ts, src/config.ts  →  presentation  →  application  →  adapters
                                                    ↘              ↘              ↘
                                                                 shared
```

- Зависимости направлены только вниз. `adapters` не импортирует `application` и `presentation`;
  `application` не импортирует ничего из `presentation`, кроме исключения ниже.
- Слои связываются в `supabase/src/bot.ts`: зависимости передаются параметрами фабрик (`create…({ client, logger })`).
  Presentation получает юзкейсы и клиент Telegram параметрами, а не импортом.
- Edge Functions импортируют из `src` только composition root (`bot.ts`, `messageService.ts`), `config.ts`, `shared/`
  и **типы** presentation.
- Общий код `src/` не зависит от рантайма: никаких `Deno.*`, `node:*`, HTTP-фреймворков и внешних модулей — только
  Web API (`fetch`, `URL`, `crypto`). Поэтому он одинаково работает в Supabase и в тестах на Node.
- Импорты — с расширением `.ts`; импорт только типов — через `import type` (иначе Node не запустит тесты).
  Синтаксис TS — только стираемый: без `enum`, `namespace` и параметров-свойств в конструкторе.
- **Временное исключение: `application → presentation/telegram/presenters/*`.** Юзкейс вызывает presenter своей
  команды и возвращает готовый ответ `Reply` (`{ text }` или `{ photo }`, см. `application/reply.ts`).
  Импортировать из presentation что-то кроме presenter'ов нельзя. Как исключение убрать — в «Planned evolution».
- Правила проверяет `supabase/tests/architecture.test.ts`; нарушение = упавший `npm test`.

## Presenter'ы

- **Именование:** файл `supabase/src/presentation/telegram/presenters/<команда>Presenter.ts`, экспорт — объект
  `<команда>Presenter` (`weatherPresenter`, `jokePresenter`). Один presenter на команду; у `/convert` один presenter
  на два юзкейса. Методы называются по тому, что они показывают: `weather(w)`, `conversion(c)`, `joke(j)`,
  `greeting(name)`; ошибки — `error(err)`; особые ответы — глаголом/существительным по смыслу (`badRequest()`, `sendFailed()`).
- **Только возвращают строки** (HTML для `parse_mode: HTML`). Никаких вызовов API, логов, исключений.
- **Весь текст ответа — в presenter'е.** Юзкейсы и адаптеры текстов не пишут: они кидают `AppError` с `code`
  и `data`, presenter по коду собирает сообщение (`error(err)`).
- Всё, что пришло извне (ввод пользователя, ответы API), проходит через `escapeHtml` из `telegram/html.ts`.
- Обращение к пользователю — на «ты». Значки: ⚠️ — ошибка/сервис недоступен, ❌ — «не нашёл», 🤔 — «не понял запрос».

## Юзкейсы и адаптеры

- Юзкейс — фабрика `create<ИмяЮзкейса>(deps)`, возвращает функцию `(input) => Promise<Reply>`.
  Интерфейсы клиентов, которые юзкейсу нужны (`WeatherClient`, `JokeClient` …), описаны в файле юзкейса.
- Ожидаемые ошибки (`AppError`) юзкейс превращает в текст через `presentErrors(run, presenter, logger)`;
  сбои внешних сервисов (`ExternalServiceError`) при этом пишутся в лог. Непредвиденные ошибки летят в контроллер,
  он отвечает `defaultPresenter.unexpectedError()`.
- **Разбор команды — только в presentation** (`parseCommand.ts`): разбиение на слова, число из строки (`10,5`),
  служебные слова `to / в / in`, «у `/joke` не больше одного слова». Юзкейс получает уже разобранные значения
  и проверяет бизнес-правила (сумма > 0, город ≤ 100 символов, категория из латиницы).
- Адаптер кидает `ExternalServiceError(<SERVICE>_UNAVAILABLE)` на любой сбой (таймаут, сеть, не 2xx, не JSON,
  неожиданный формат) и `NotFoundError` там, где сервис явно сказал «не найдено». URL в текст ошибки не попадает.
- Новые коды ошибок — только в `ErrorCode` (`shared/errors.ts`).

## Edge Functions

| Функция | Метод | Доступ | Что делает |
|---|---|---|---|
| `telegram-webhook` | POST | заголовок `X-Telegram-Bot-Api-Secret-Token` = `WEBHOOK_SECRET`, иначе 401 | Update → `handleUpdate`; 200 после обработки, даже при ошибке — чтобы Telegram не повторял |
| `set-webhook` | POST | `Authorization: Bearer <WEBHOOK_SECRET>`, иначе 401 | `setWebhook` на адрес `telegram-webhook` + меню команд. Повторный вызов безопасен: тот же адрес и секрет, `drop_pending_updates: false` |
| `health` | GET | открыта | `200 {"status":"ok"}` — без конфигурации, секретов и внешних вызовов |
| `messages` | GET, POST | `Authorization: Bearer <WEBHOOK_SECRET>`, иначе 401 | `GET ?chat_id=&limit=` — последние сообщения чата (limit 1–100, по умолчанию 20); `POST` JSON `{chat_id, message_id, username?, first_name?, last_name?, text?, sent_at}` → 201, повтор → 200 `created:false`. 400 — неверный ввод, 503 — сбой базы (подробности только в лог) |

- **`verify_jwt = false` для всех функций — в `supabase/config.toml`**, а не только флагом `--no-verify-jwt`:
  Telegram не умеет присылать JWT, а `health` должна открываться без ключей. Подлинность проверяет сам код.
- Новая функция: папка `supabase/functions/<имя>/index.ts` с `Deno.serve(handler)`, обработчик — в `_shared/`
  (чтобы тестировать его без Deno), запись `[functions.<имя>]` с `verify_jwt` в `config.toml`.
- Update обрабатывается **до** ответа: после ответа инстанс могут остановить. Таймаут внешних API — 8 с.
- **База данных — только из функции `messages`, через SDK `supabase-js` и PostgREST** (способ 3 из курса; прямой драйвер
  `pg` не используем). Цепочка: `functions/messages/index.ts` (`createClient<Database>(SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY)`) → `createMessageService({ client })` → юзкейсы UC-7/UC-8 → `adapters/messageSupabaseClient.ts`.
  Весь доступ к таблицам — только в адаптере, SQL в коде нет; обработчик `_shared/messages.ts` — только HTTP.
  Адаптер получает готовый клиент и тестируется на Node с подделкой query builder. Сменить способ доступа — заменить адаптер.
  **Типы схемы:** после каждой миграции — `supabase gen types typescript --local > supabase/src/shared/database.types.ts`,
  затем `npm run check` (ловит опечатки в таблицах и колонках).
  Схема — миграции `supabase/migrations/` (таблицы `telegram_messages` и `message_log`, RLS включён, политик нет).
  Таблицы меняются **только миграциями** (`supabase migration new <имя>`), руками в Studio или `psql` — нет.
  После миграции обновить [ER-диаграмму](docs/diagrams/data/1-er.md).
- **Внешние пакеты — только из списка** `ALLOWED_PACKAGES` в `tests/architecture.test.ts` (сейчас
  `npm:@supabase/supabase-js@x.y.z`, точная версия не моложе суток — иначе Deno её не скачает): в `functions/<имя>/index.ts`
  — любой импорт, в `src` — только `import type`. Причина: `_shared` и `src` запускаются в тестах на Node, где спецификаторов
  `npm:` нет, а `import type` Node стирает целиком. `deno.json` → `nodeModulesDir: "none"`: `deno check` берёт пакеты из кеша Deno.
- Память инстанса (дедупликация `update_id`, кеш валют, имя бота) живёт до холодного старта — это оптимизация,
  а не хранилище.

## Конфигурация и секреты

- Общий код читает только объект окружения, который передала функция: `loadConfig(Deno.env.toObject())`.
  Файлы с секретами код не открывает.
- Секреты — в **Supabase Secrets**: `supabase secrets set --env-file supabase/functions/.env`. Файл
  `supabase/functions/.env` есть только на машине разработчика (в `.gitignore`); шаблон — `supabase/functions/.env.example`.
- Обязательные: `TELEGRAM_TOKEN`, `WEATHER_API_KEY`, `WEBHOOK_SECRET` (32–256 символов `A-Z a-z 0-9 _ -`).
  Без них функция не работает: одна строка `✖ Ошибка конфигурации: …` в лог (без значений) и `500 {"error":"configuration"}`.
- Локально — те же имена переменных в `supabase/functions/.env.local`, но значения **dev-бота** (свой токен и свой
  `WEBHOOK_SECRET`). Токен основного бота локально не используется.
- `SUPABASE_URL` Supabase задаёт сам; из него строится адрес webhook (`…/functions/v1/telegram-webhook`).
- `SUPABASE_SERVICE_ROLE_KEY` (ключ, обходит RLS) Supabase тоже задаёт сам — и в облаке, и в `functions serve`. Нужен только
  `messages`; без него функция отвечает `500 {"error":"configuration"}`. Логгер его маскирует, наружу он не уходит.
- Необязательные: `JOKE_API_URL`, `DOG_API_URL` — для проверки «сервис недоступен».
- Секреты не коммитятся никогда и не печатаются в лог (логгер заменяет их на `***`).

## Деплой

- Только через CLI: `supabase functions deploy --use-api` (сборка на стороне Supabase, Docker не нужен).
  Без имени деплоятся все функции из `config.toml` вместе с их `verify_jwt`.
- После первого деплоя и после смены `WEBHOOK_SECRET` — один вызов `set-webhook` (см. README).
- Проверка: `GET https://<project-ref>.supabase.co/functions/v1/health` → `200 {"status":"ok"}`;
  `getWebhookInfo` показывает адрес Supabase, `last_error_message` пустой.
- Логи — Dashboard → Edge Functions → функция → Logs.

## Локальная разработка

- Нужны Docker Desktop (запущен), Supabase CLI, Deno 2, cloudflared. Схема — `docs/diagrams/c4/4-1-deployment-local.md`.
- **Отдельный dev-бот** со своим токеном в `supabase/functions/.env.local`: у бота один webhook, и локальный запуск
  перенаправляет его на туннель. Основной бот и его webhook на Supabase локально не трогаются.
- `deno task dev:start` (`scripts/dev/start.ts`): проверяет Docker и `.env.local` → `dev:stack:start` →
  туннель → webhook → `dev:functions`. Ctrl+C останавливает только функции; стек и туннель остаются,
  поэтому повторный запуск быстрый и webhook не меняет. Всё остановить — `deno task dev:stop`.
- **Минимум сервисов:** `dev:stack:start` = `supabase start -x …` — запущены только Postgres, Kong (шлюз на
  `127.0.0.1:54321`) и PostgREST (нужен `supabase-js`), остальные сервисы стека выключены. Если CLI не может скачать
  образ PostgREST версии из `supabase/.temp/rest-version` (её пишет `supabase link`), переименуйте этот файл. Функции поднимает `supabase functions serve`
  (контейнер edge-runtime) с `--env-file supabase/functions/.env.local`.
- **Туннель:** быстрый туннель cloudflared (без аккаунта) на `127.0.0.1:54321`, работает в фоне, PID и адрес —
  в `.dev/` (в `.gitignore`). Адрес меняется при каждом новом запуске cloudflared; новое имя появляется в DNS
  примерно через минуту — если Telegram ответил «Failed to resolve host», повторить `deno task dev:webhook`.
- **Webhook:** `scripts/dev/webhook.ts` вызывает тот же `registerWebhook`, что и `set-webhook` в проде, но только
  если `getWebhookInfo` показывает другой адрес. Ошибки Telegram API печатаются без токена (`bot***`).

## Решения дизайн-ревью (/joke, /dog)

Что не описано в ТЗ `docs/specs/03-joke.md` и `04-dog.md` и как решили:

| № | Вопрос | Решение |
|---|---|---|
| D-1 | На каком слое отправляется фото | В presentation: юзкейс возвращает `{ photo: url }`, контроллер вызывает `sendPhoto`. Бизнес-слой не знает про Telegram |
| D-2 | Как отправлять фото | `sendPhoto` по URL: Telegram сам скачивает картинку, бот байты не гоняет |
| D-3 | Ошибка `sendPhoto` | Ловит контроллер, отвечает `dogPresenter.sendFailed()` (ТЗ 04-dog, AC-6). Если упал и запасной `sendMessage` — только лог |
| D-4 | Какие ссылки Dog CEO принимать | Только `https://images.dog.ceo/…`; иначе — «сервис недоступен». Чужая ссылка в чат не попадёт |
| D-5 | «Не найдено» у JokeAPI | HTTP 400 + `code: 106` (и для неизвестной категории, и для категории без safe-шуток, например `Dark`) → `JOKE_NOT_FOUND`; остальное → `JOKE_UNAVAILABLE` |
| D-6 | Категория в URL | Только `[A-Za-z]{1,20}`, `encodeURIComponent`; иначе «не нашёл» без запроса к API. Список категорий не храним — регистр и допустимость проверяет JokeAPI |
| D-7 | Где проверять «лишние слова» у `/joke` | В разборе команды (presentation), ответ — `jokePresenter.badRequest()` |
| D-8 | Ответ по умолчанию в группах | ТЗ требует отвечать на любое сообщение; в **группах бот молчит** (иначе отвечал бы на команды других ботов), в личке — список команд из ТЗ |
| D-9 | Тон | Все сообщения на «ты» (как в ТЗ), включая старые команды |
| D-10 | Приветствие | Дословно из ТЗ (FR-3) |
| D-11 | Таймауты и повторы | Таймаут внешних вызовов 8 с, повторов нет; Telegram получает `200 OK` после обработки (на Supabase работа после ответа ненадёжна) |
| D-12 | Проверка отказов | Адреса `JOKE_API_URL`, `DOG_API_URL` настраиваются — для AC «неверный адрес в настройках» |

Решения по функции `messages` (M-1…M-12: доступ к данным на стороне сервиса, слои, supabase-js, дубли, доступ, типы схемы) — в
[ТЗ 05-messages](docs/specs/05-messages.md#7-решения-дизайн-ревью).

## Как добавить команду

1. ТЗ — в `docs/specs/`; выписать неясности, решения — в таблицу выше.
2. Диаграммы: юзкейс и сценарии успеха/отказа в `docs/use-cases/`, C4 (контекст, контейнеры,
   компоненты по сценарию, deployment) в `docs/diagrams/`. Перерисовать SVG: `npm run docs:diagrams`.
3. Код снизу вверх в `supabase/src`: адаптер → `ErrorCode` → юзкейс → presenter → строка в `routes` контроллера
   и в `BOT_COMMANDS`, сборка в `bot.ts`. Новая Edge Function не нужна: все команды идут через `telegram-webhook`.
4. Тесты: `npm test` (включая архитектурный), типы: `npm run check`.
5. Проверка локально: `deno task dev:start` и сообщение dev-боту.
6. Деплой: `npm run deploy`, затем вызов `set-webhook` (обновит меню команд). Строки ручной проверки — в таблицу
   в `README.md`, пройти их в продакшене.

## Админка и её API

- Фронтенд — репозиторий `bot-frontend` (свои `AGENTS.md` и `docs/`). Здесь — только бэкенд для него.
- **Контракт** — [docs/api/admin-api.md](docs/api/admin-api.md). Меняется сначала контракт, потом функции и фронтенд.
  ID (`chat_id`, `message_id`, `id`) в JSON — строки: в JavaScript `number` теряет точность после 2^53.
- Функции `admin-chats`, `admin-messages` (**ещё не написаны**) — как остальные: `index.ts` + обработчик в `_shared/`,
  `verify_jwt = false` в `config.toml`. Отличие — **CORS**: заголовки `Access-Control-Allow-*` на каждом ответе,
  включая ошибки, и `OPTIONS` → `204`; иначе браузер со страницы на Render ответ не покажет.
- Данные — таблица `message_log` (миграция `20261223090513_create_message_log.sql`). Пишет в неё `telegram-webhook`
  (по ТЗ 05-message-log, **ещё не сделано**), читают только функции админки. Порядок страницы — `sent_at desc, id desc`.

## Planned evolution

- **Убрать исключение application → presentation.** Юзкейс возвращает результат (модель или ошибку-код),
  presenter вызывает контроллер. Тогда `application` перестанет зависеть от Telegram-текстов, а `presentErrors`
  переедет в presentation.
- Повтор запроса к внешним API при сетевой ошибке (1 повтор с задержкой) — если сбои станут заметны.
- Дедупликация `update_id` и кеш справочника валют — в таблице Postgres проекта (сейчас в памяти инстанса функции).
- **Отдельная роль Postgres для `messages`** — только `insert` и `select` на `telegram_messages`, свой секрет с адресом
  базы вместо ключа `service_role` (сейчас он открывает все таблицы в обход RLS, см. `docs/specs/security.md`).
- `telegram-webhook` пишет каждое входящее и свой ответ в `message_log` (ТЗ 05-message-log; сейчас база — только через `messages`).
- Функции `admin-chats`, `admin-messages` по контракту; авторизация админки (сейчас в контракте открытый вопрос).
- Тест адаптера на живом локальном стеке (сейчас — подделка query builder), пропуск без Docker.
- Тесты ещё и на Deno (`deno test`), когда Deno будет в CI.
- Диаграммы: при необходимости перейти с Mermaid на PlantUML (`.puml`) — сейчас Mermaid в `.md`, diff смотрим по `.md`.
