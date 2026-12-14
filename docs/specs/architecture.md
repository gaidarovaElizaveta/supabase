# Спецификация: архитектура

Как устроен 01-bot: где работает, слои, правило зависимостей. Что бот умеет — в [функциональной спецификации](functional.md),
как защищён канал с Telegram — в [спецификации безопасности](security.md).

**Где работает.** Продакшен — Supabase Edge Functions (Deno, Supabase Edge Runtime): три функции
`telegram-webhook`, `set-webhook`, `health` по адресам `https://<project-ref>.supabase.co/functions/v1/<функция>`.
HTTPS терминирует Supabase, секреты лежат в Supabase Secrets, webhook регистрируется вызовом `set-webhook`.
Функции выкатываются с машины разработчика: `supabase functions deploy --use-api` (сборка на стороне Supabase, без Docker).
Локальная разработка — минимальный стек Supabase в Docker (Postgres, Kong, Edge Runtime) за туннелем cloudflared,
с отдельным dev-ботом; запуск одной командой `deno task dev:start` (схема — [deployment: машина разработчика](../diagrams/c4/4-1-deployment-local.md)).
Тесты (`npm test`) Docker не требуют.

Правила для тех, кто меняет код (слои, presenter'ы, именование, как добавить команду) — в [AGENTS.md](../../AGENTS.md).
Этот документ объясняет, почему всё устроено так.

---

## Диаграммы

C4-диаграммы (контекст, контейнеры, компоненты по каждому юзкейсу, deployment на машине разработчика и в Supabase,
динамика `/weather`) — в [docs/diagrams](../diagrams/README.md); юзкейсы и сценарии — в [docs/use-cases](../use-cases/1-use-cases.md).

---

## Edge Functions и общий код

**Edge Functions — оболочка вокруг бота.** HTTP живёт только в `supabase/functions/`: у каждой функции короткий
`index.ts` (`Deno.serve(...)`), обработчики — в `supabase/functions/_shared/`:

| Функция | Обработчик | Что делает |
|---|---|---|
| `telegram-webhook` | `_shared/telegramWebhook.ts` | Цепочка «метод → secret token → content-type → лимит тела 256 КБ → JSON → `update_id` → дедупликация → `await handleUpdate` → `200 ok`» |
| `set-webhook` | `_shared/setWebhook.ts` | `POST` с `Authorization: Bearer <WEBHOOK_SECRET>` → `getWebhookInfo`, `setWebhook`, `setMyCommands` → `{ok, url, previous_url, changed}` |
| `health` | `_shared/health.ts` | `GET` → `200 {"status":"ok"}`, без конфигурации и внешних вызовов |

`_shared/http.ts` — общие помощники: ответы `json` / `text`, сравнение секретов за постоянное время (`isValidSecret`,
SHA-256 через `crypto.subtle`) и `withConfig(env, build)`, который загружает конфигурацию и собирает обработчик.
Обработчики используют только Web API (`Request`, `Response`, `crypto.subtle`), поэтому одинаково работают в Deno
и в тестах под Node.

**Почему `200` после обработки.** На Render ответ уходил сразу, а команда обрабатывалась в фоне. В Edge Function так нельзя:
после ответа Supabase может остановить инстанс, и фоновая работа оборвётся. Поэтому `handleUpdate` выполняется до ответа;
внешние вызовы ограничены таймаутом 8 с, Telegram дожидается. Ошибка обработки пишется в лог, а ответ всё равно `200` —
иначе Telegram повторял бы то же сообщение.

**Общий код бота — `supabase/src`, без HTTP.** `bot.ts` — composition root: `createBot(config, logger)` собирает адаптеры,
юзкейсы и контроллер и отдаёт `{ handleUpdate, registerWebhook }`. Функции получают уже готовый объект бота
и передают ему разобранный `Update`. Application и Adapters не знают ни про Deno, ни про HTTP.

**Юзкейсы — фабрики-функции слоя application**, один файл на задачу пользователя: `showHelp`, `getCurrentWeather`,
`convertCurrency`, `listCurrencies`, `getJoke`, `getRandomDogPhoto`. `create<Юзкейс>(deps)` возвращает функцию
`(input) => Promise<Reply>`, где `Reply` — `{ text }` или `{ photo }`. Классов с `execute()` нет — при шести
юзкейсах это была бы лишняя церемония.

**Тексты — только в presenter'ах** (`supabase/src/presentation/telegram/presenters/<команда>Presenter.ts`). Юзкейс вызывает
presenter своей команды и возвращает готовый `Reply`; это **временное исключение** из правила зависимостей
(application → presenters). Оно сделано, чтобы не держать в контроллере таблицу «юзкейс → presenter»; убрать его —
в «Planned evolution» AGENTS.md.

**Конфигурация — только из окружения.** `supabase/src/config.ts` — чистая функция `loadConfig(env)`: получает объект
окружения (в функции — `Deno.env.toObject()`, в тестах — обычный объект), проверяет обязательные секреты и возвращает
неизменяемый `config`. Файлы с секретами код не открывает: в облаке переменные задаются `supabase secrets set`, `SUPABASE_URL`
Supabase передаёт сам, из него `webhookUrl(config)` строит адрес `…/functions/v1/telegram-webhook`.
Без обязательной переменной функция пишет одну строку в лог и отвечает `500`. Подробно — в [security.md](security.md#хранение-секретов).

**`verify_jwt = false`** у всех трёх функций, зафиксирован в [`supabase/config.toml`](../../supabase/config.toml), а не только
флагом CLI: обычный `supabase functions deploy` не включит проверку обратно. По умолчанию Supabase пускает к функции только
запросы с JWT проекта, а Telegram его прислать не может. Подлинность проверяют сами функции — secret token и `Bearer WEBHOOK_SECRET`.

**Правило зависимостей:** presentation → application → adapters, все могут использовать shared.
Нижний слой ничего не знает о верхнем: адаптеры не знают про команды, юзкейсы — про Telegram API и HTTP.
Слои собираются в одном месте — `supabase/src/bot.ts`, зависимости передаются через параметры фабрик,
поэтому любой слой легко подменить в тестах. Edge Functions импортируют из `src` только `bot.ts`, `config.ts`, shared и типы.
Правило проверяет `supabase/tests/architecture.test.ts`.

| Слой | Что делает | Чего не делает |
|---|---|---|
| Edge Functions (`supabase/functions`) | HTTP: метод, проверка подлинности, лимит тела, JSON, дедупликация, код ответа | Не разбирает команды, не пишет тексты |
| Presentation | Разбор команд, роутинг на юзкейс, отправка ответа (`sendMessage` / `sendPhoto`), регистрация webhook, тексты (presenter'ы) | Не ходит во внешние API напрямую, не проверяет бизнес-правила, не знает про HTTP |
| Application | Юзкейсы с их правилами — «город не пустой», «сумма > 0», «валюта поддерживается», «категория из латиницы», «ссылка только на images.dog.ceo» | Не знает про Telegram API и формат ответов внешних API, сам текст не пишет |
| Adapters | Вызовы WeatherAPI / Frankfurter / JokeAPI / Dog CEO / Telegram, перевод DTO в модели и ошибки | Не содержит бизнес-логики и текстов |
| Shared | `AppError` + `ErrorCode`, логгер с маскировкой секретов, типы моделей | Не импортирует слои |

Ошибки: адаптеры выбрасывают `NotFoundError` / `ExternalServiceError`, юзкейсы — `ValidationError`; у каждой
есть `code` из `ErrorCode` и `data`. Текст по коду собирает presenter (`error(err)`), технические детали идут только в лог
(в Supabase — Dashboard → Edge Functions → Logs).

**Состояние в памяти** живёт в пределах инстанса функции: кеш справочника валют (12 ч), дедупликация `update_id`,
имя бота из `getMe`. После холодного старта всё запрашивается заново; хранилища у бота нет.

---

## История

До переезда бот работал на Render как Node.js-сервис на Hono: HTTPS терминировал Render, webhook бот регистрировал сам
при старте, локально Telegram достучивался до ноутбука через SSH-туннель localhost.run. При переезде на Supabase
HTTP-слой (Hono) заменили Edge Functions, код переписан на TypeScript (`.mjs` → `.ts`), регистрация webhook вынесена
в отдельную функцию `set-webhook`. Для прода туннель больше не нужен; локально туннель вернулся в другой роли —
cloudflared ведёт к локальному стеку Supabase, и через него ходит только отдельный dev-бот.

---

Связанные документы: [функциональная спецификация](functional.md) · [безопасность](security.md) · [диаграммы](../diagrams/README.md) · [AGENTS.md](../../AGENTS.md)
