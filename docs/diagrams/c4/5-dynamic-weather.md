# C4 · Динамическая диаграмма — UC-2 «Узнать погоду» (`/weather Минск`)

Как один запрос проходит через Edge Function и слои бота.

```mermaid
sequenceDiagram
    autonumber
    actor U as Пользователь
    participant TG as Telegram Bot API
    participant F as Edge Function<br/>telegram-webhook
    participant H as commandController<br/>+ parseCommand
    participant UC as getCurrentWeather<br/>(UC-2, application)
    participant WC as weatherApiClient<br/>(adapters)
    participant W as WeatherAPI.com
    participant P as weatherPresenter

    U->>TG: /weather Минск
    TG->>F: HTTPS POST /functions/v1/telegram-webhook<br/>X-Telegram-Bot-Api-Secret-Token
    F->>F: POST ✓, secret token ✓ (SHA-256, постоянное время)<br/>application/json ✓, тело ≤ 256 КБ, JSON ✓, update_id новый
    F->>H: await handleUpdate(update)
    H->>H: разбор: команда weather, город «Минск»
    H->>UC: getCurrentWeather({ city: "Минск" })
    UC->>UC: город не пустой, ≤ 100 символов
    UC->>WC: getCurrent("Минск")
    WC->>W: GET current.json?q=Минск&lang=ru
    W-->>WC: JSON
    WC-->>UC: Weather (модель)
    UC->>P: weather(w) — временное исключение
    P-->>UC: HTML-текст
    UC-->>H: Reply { text }
    H->>TG: sendMessage (HTTPS, bot token)
    TG-->>U: 📍 Минск … °C
    H-->>F: готово
    F-->>TG: 200 ok (после обработки)
```

🖼 Картинка: [svg/5-dynamic-weather.svg](svg/5-dynamic-weather.svg)

Чужой запрос (без верного secret token) останавливается на шаге 3 с ответом `401`, и его тело даже не читается.

Ответ `200` отдаётся **после** обработки: после ответа Supabase может остановить инстанс функции, и фоновая работа
не доделалась бы. Внешние запросы ограничены таймаутом 8 с, так что Telegram дожидается ответа. Если обработка упала,
функция всё равно отвечает `200` (ошибка — в лог): иначе Telegram повторял бы то же сообщение.
Повтор с тем же `update_id` в пределах инстанса получает `200` без повторной обработки.

Назад: [Deployment — production](4-2-deployment-production.md) · [Оглавление](../README.md)
