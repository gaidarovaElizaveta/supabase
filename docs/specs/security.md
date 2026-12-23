# Спецификация: безопасность канала Telegram ↔ бот

Цель — быть уверенными, что запрос на webhook отправил именно Telegram, что его никто не прочитал и не подменил по пути,
и что перерегистрировать webhook может только владелец бота. Отдельно — как защищены функция `messages` и база Postgres.

## «Договор» между Telegram и приложением

1. **Общий секрет** `WEBHOOK_SECRET` — 32–256 символов `A-Z a-z 0-9 _ -`
   (например, `openssl rand -base64 48 | tr -d "=+/\n" | cut -c1-48`), задаётся в Supabase Secrets вместе с остальными
   секретами (см. «Хранение секретов» ниже). Короче 32 символов или с недопустимыми символами — функции отвечают `500`.
2. Разработчик один раз вызывает Edge Function `set-webhook` с заголовком `Authorization: Bearer <WEBHOOK_SECRET>`.
   Функция вызывает `setWebhook` **по HTTPS с bot token** и передаёт Telegram адрес `telegram-webhook` и этот секрет в `secret_token`.
   Канал регистрации защищён дважды: перерегистрировать webhook напрямую в Telegram может только тот, кто знает bot token,
   а через `set-webhook` — только тот, кто знает `WEBHOOK_SECRET`.
3. Дальше Telegram прикладывает секрет к **каждому** запросу в заголовке `X-Telegram-Bot-Api-Secret-Token`.
   Его знают только две стороны — Telegram и наш проект Supabase. Функция `telegram-webhook` проверяет его первым делом.

```mermaid
flowchart LR
    tg["Telegram Bot API"] -- "HTTPS + secret token" --> edge["Supabase edge<br/>project-ref.supabase.co, TLS-терминация"]
    edge -- "verify_jwt = false" --> fn["Edge Function<br/>telegram-webhook"]
    dev["Разработчик"] -- "HTTPS, Bearer WEBHOOK_SECRET" --> edge
    edge -- "verify_jwt = false" --> sw["Edge Function<br/>set-webhook"]
    sw -- "setWebhook, bot token" --> tg
```

## Почему `verify_jwt = false`

По умолчанию Supabase пускает к Edge Function только запросы с JWT проекта (`anon` или ключ пользователя) в `Authorization`.
Telegram такой заголовок прислать не может: в `setWebhook` задаются только адрес и `secret_token`. Поэтому проверка JWT
выключена у всех функций в [`supabase/config.toml`](../../supabase/config.toml) — в конфиге, а не только флагом
`--no-verify-jwt`, чтобы обычный `supabase functions deploy` её не включил. Взамен функции проверяют доступ сами:

| Функция | Кто вызывает | Проверка |
|---|---|---|
| `telegram-webhook` | Telegram | `POST` и заголовок `X-Telegram-Bot-Api-Secret-Token` = `WEBHOOK_SECRET`, иначе `401` |
| `set-webhook` | разработчик (`curl`) | `POST` и `Authorization: Bearer <WEBHOOK_SECRET>`, иначе `401` (или `405`) |
| `health` | кто угодно | проверки нет: ответ `{"status":"ok"}` не содержит секретов, функция не читает конфигурацию и никуда не ходит |
| `messages` | клиент API (`curl`, скрипт) | `GET` / `POST` и `Authorization: Bearer <WEBHOOK_SECRET>`, иначе `401` (или `405`) |

## Уровни защиты

| # | Механизм | От чего защищает |
|---|---|---|
| 1 | **TLS** до Supabase (доверенный сертификат `*.supabase.co`, терминирует Supabase) | Прослушивание и подмена в интернете |
| 2 | **Secret token** в заголовке, сравнение за постоянное время (SHA-256 обоих значений через `crypto.subtle`, побайтно без раннего выхода) | Поддельные запросы от тех, кто узнал адрес функции; атаки по времени |
| 3 | Секрет проверяется до чтения тела; `Content-Type: application/json`; лимит тела 256 КБ | Перегрузка, мусор, большие тела |
| 4 | **`set-webhook` только с `Bearer WEBHOOK_SECRET`** | Перерегистрация webhook на чужой адрес или с чужим секретом |
| 5 | **Дедупликация `update_id`** (в памяти инстанса) | Повторная обработка (ретраи Telegram, replay перехваченного запроса) |
| 6 | `allowed_updates: ["message"]` | Лишние типы событий |
| 7 | Экранирование HTML во всех ответах | Инъекции разметки через ввод пользователя / ответы API |
| 8 | **Секретов нет в репозитории**: только Supabase Secrets; `supabase/functions/.env` в `.gitignore` | Утечка через git |
| 9 | Логгер маскирует секреты, URL с ключами не попадают в ошибки; ответы функций секретов не содержат | Утечка секретов в логах (Dashboard → Edge Functions → Logs) и ответах |
| 10 | **`messages` только с `Bearer WEBHOOK_SECRET`**, лимит тела 256 КБ, проверка полей до обращения к базе | Чужая запись и чтение сообщений, мусор в базе |
| 11 | **SQL в коде нет**: запросы собираются методами `supabase-js`, значения уходят данными, SQL строит PostgREST | SQL-инъекции через поля сообщения |
| 12 | **RLS на `telegram_messages` без политик**; ключ `service_role` — только в окружении функции | Чтение и запись таблицы через REST API Supabase с публичным anon-ключом |
| 13 | Ошибка базы → `503 {"error":"database"}` без подробностей; ключ `service_role` в логе замаскирован | Утечка ключа и структуры базы |

## Почему нет проверки IP Telegram

Telegram шлёт webhooks из `149.154.160.0/20` и `91.108.4.0/22`, и по этим сетям можно дополнительно фильтровать
запросы. Но функция видит отправителя только через заголовки, которые проставляет инфраструктура Supabase, и формат
этих заголовков не входит в договор с нами. Проверка на них была бы хрупкой, а защиту уже даёт secret token, поэтому её нет в коде.
Если понадобится, её место — в `_shared/telegramWebhook.ts` сразу после проверки секрета.

## Почему не mTLS / подпись тела

Telegram не умеет предъявлять клиентский сертификат и не подписывает тело запроса (HMAC) — единственный механизм аутентификации webhook,
который он поддерживает, это `secret_token`. Поэтому «печать» = секрет + шифрование на всём пути.
Загрузка собственного сертификата в `setWebhook` (`certificate`) нужна только при хостинге с self-signed сертификатом;
у Supabase сертификат доверенный.

## Хранение секретов

| Переменная | Что это | Кто знает |
|---|---|---|
| `TELEGRAM_TOKEN` | токен бота: им подписан каждый вызов Bot API, в том числе `setWebhook` | Telegram и мы |
| `WEATHER_API_KEY` | ключ WeatherAPI.com | WeatherAPI и мы |
| `WEBHOOK_SECRET` | «печать» webhook (`secret_token`) и ключ к `set-webhook` | Telegram и мы |
| `SUPABASE_URL` | адрес проекта, из него строится адрес webhook; не секрет | задаёт Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | ключ `service_role`: доступ ко всем таблицам через PostgREST **в обход RLS**; нужен только функции `messages`. Никогда не уходит на клиент, логгер его маскирует | задаёт Supabase |

- **Код секретов не хранит и не создаёт.** `supabase/src/config.ts` получает объект окружения (`Deno.env.toObject()`)
  и файлы не открывает.
- **Секреты задаются в Supabase**: `supabase secrets set --env-file supabase/functions/.env`. Файл `supabase/functions/.env`
  лежит только локально и в `.gitignore`; в репозитории — только [`supabase/functions/.env.example`](../../supabase/functions/.env.example)
  с пустыми значениями. Необязательные `JOKE_API_URL`, `DOG_API_URL` — там же.
- **Локально — отдельный dev-бот.** Его токен и свой `WEBHOOK_SECRET` лежат в `supabase/functions/.env.local`
  (в `.gitignore`), функции получают их через `supabase functions serve --env-file …`. Токен основного бота
  локально не используется, поэтому локальный запуск не может перенаправить его webhook.
- **Без обязательной переменной бот не работает, но и не молчит.** Если `TELEGRAM_TOKEN`, `WEATHER_API_KEY` или `WEBHOOK_SECRET`
  не заданы или пусты, а также если у `WEBHOOK_SECRET` неверный формат, функция пишет в лог одну строку
  `✖ Ошибка конфигурации: …` со списком недостающих переменных (без значений и стектрейса) и на каждый запрос отвечает
  `500 {"error":"configuration"}`. Это проверяют тесты [config.test.ts](../../supabase/tests/config.test.ts)
  и [functions.test.ts](../../supabase/tests/functions.test.ts).
- **В логах** значения секретов заменяются маской (`registerSecret` в `shared/logger.ts`); `HttpError` не включает URL, где бывает токен.

## База данных: известный риск

Функция `messages` ходит в PostgREST с ключом `service_role`: он обходит RLS и открывает все таблицы схемы `public`.
Ошибка в коде функции могла бы затронуть не только `telegram_messages`. Сейчас это компенсируют то, что ключ есть только
в окружении функции, и то, что весь доступ к базе — в одном адаптере (`messageSupabaseClient.ts`). План — более узкий
доступ: отдельная роль с `insert` и `select` только на `telegram_messages` (AGENTS.md, «Planned evolution»).

## Админка: открытый доступ к журналу (план)

API админки (`admin-chats`, `admin-messages`, [контракт](../api/admin-api.md)) вызывается из браузера со статического сайта
на Render, поэтому `WEBHOOK_SECRET` туда положить нельзя: всё, что попадает в сборку фронтенда (`VITE_*`), видно любому,
кто открыл сайт. В первой версии контракта функции админки без авторизации и с CORS `*` — то есть журнал переписки читает
любой, кто знает адрес. Смягчение сейчас: функции только читают, сайт закрыт от поисковиков (`X-Robots-Tag: noindex`).
До реальных пользовательских данных нужна авторизация владельца (например, Supabase Auth и проверка JWT в функции,
CORS на конкретный домен Render) — это открытый вопрос контракта. Функций в коде ещё нет.

## Ротация секрета

1. Сгенерировать новый `WEBHOOK_SECRET`: `openssl rand -base64 48 | tr -d "=+/\n" | cut -c1-48`,
   записать в `supabase/functions/.env` и задать в Supabase: `supabase secrets set WEBHOOK_SECRET=<новый>`
   (или `supabase secrets set --env-file supabase/functions/.env`). Новые инстансы функций получат его сами, передеплой не нужен.
2. Перерегистрировать webhook с новым секретом:

   ```bash
   curl -X POST https://<project-ref>.supabase.co/functions/v1/set-webhook \
        -H "Authorization: Bearer <новый WEBHOOK_SECRET>"
   ```

   В ответе `{"ok":true,…}`. Между шагами 1 и 2 Telegram ещё присылает старый секрет и получает `401`; эти обновления
   он повторит и доставит после шага 2.
3. Передать новый секрет клиентам функции `messages`: со старым они получают `401`.

`TELEGRAM_TOKEN` меняется через @BotFather (`/revoke`), `WEATHER_API_KEY` — в кабинете WeatherAPI; после замены —
`supabase secrets set …`, для нового `TELEGRAM_TOKEN` затем ещё раз `POST set-webhook`.

## История

До переезда на Supabase бот работал на Render, а локально — за SSH-туннелем localhost.run на `127.0.0.1:3000`;
уровни защиты включали туннель и прослушивание только loopback. В Supabase их роль играют TLS Supabase и проверки
внутри функций.

## Локальная разработка

`deno task dev:start` открывает быстрый туннель cloudflared: публичный `https://….trycloudflare.com` ведёт на
`127.0.0.1:54321` (Kong локального стека). Что защищает в этой схеме:

- **Тот же `secret_token`.** Webhook dev-бота регистрируется с `WEBHOOK_SECRET` из `.env.local`; `telegram-webhook`
  без верного заголовка отвечает `401`, как в проде. Адрес туннеля случайный и живёт только пока открыт туннель.
- **Только dev-бот.** Через туннель приходят обновления dev-бота; основной бот и его webhook в Supabase не затрагиваются.
- **Токен не печатается.** Ошибки обращения к Telegram API в `scripts/dev/webhook.ts` выводятся с маской `bot***`:
  текст ошибки `fetch` содержит полный URL запроса, а в нём токен.
- **Остановка.** `deno task dev:stop` закрывает туннель; после этого адрес недоступен, а при следующем запуске будет новым.

---

Связанные документы: [архитектура](architecture.md) · [функциональная спецификация](functional.md) · [ТЗ 05-messages](05-messages.md) · [диаграммы](../diagrams/README.md)
