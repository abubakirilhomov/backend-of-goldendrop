# GOLDEN-DROP Backend API Documentation

Base URL: `http://localhost:3001/api`

---

## Общие правила

### Авторизация
Для защищённых эндпоинтов передавайте JWT-токен в заголовке:
```http
Authorization: Bearer <token>
```

### Формат ошибок
```json
{
  "success": false,
  "message": "Описание ошибки",
  "code": "ERROR_CODE"
}
```

Основные коды ошибок:
- `400` — `VALIDATION_ERROR`, `INSUFFICIENT_BALANCE`, `INVALID_AMOUNT`, `AMOUNT_TOO_LARGE`, `INVALID_COUNT`, `INVALID_PRICE`, `ALREADY_LISTED`, `SELF_PURCHASE`, `LISTING_NOT_ACTIVE`, `EMPTY_CASE`, `PROMO_EXPIRED`, `PROMO_LIMIT_REACHED`, `DAILY_BONUS_COOLDOWN`, `INVALID_TRADE_UP`, `MIXED_RARITY`, `INVALID_RARITY_FOR_TRADE_UP`
- `401` — `UNAUTHORIZED`, `TOKEN_INVALID`, `INVALID_CREDENTIALS`
- `403` — `FORBIDDEN`
- `404` — `NOT_FOUND`, `CASE_NOT_FOUND`, `ITEM_NOT_FOUND`, `LISTING_NOT_FOUND`, `LISTING_UNAVAILABLE`, `PROMO_NOT_FOUND`
- `409` — `USER_EXISTS`, `USERNAME_TAKEN`, `PROMO_ALREADY_REDEEMED`
- `429` — `RATE_LIMIT_EXCEEDED`
- `500` — `INTERNAL_ERROR`

---

## 1. Health Check

### `GET /api/health`
Проверка работоспособности сервера.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "service": "GOLDEN-DROP API",
  "status": "ok",
  "timestamp": "2026-11-27T14:00:00.000Z"
}
```

---

## 2. Авторизация (`/api/auth`)

### `POST /api/auth/register`
Регистрация нового пользователя. Начисляет приветственный бонус `1000` монет и создаёт запись в `transactions`.

**Тело запроса:**
```json
{
  "username": "PlayerOne",
  "email": "player@example.com",
  "password": "password123"
}
```
- `username`: 3–20 символов (`a-z`, `A-Z`, `0-9`, `_`)
- `email`: валидный email
- `password`: минимум 6 символов

**Ответ (`201 Created`):**
```json
{
  "success": true,
  "user": {
    "id": "usr-a1b2c3d4",
    "username": "PlayerOne",
    "email": "player@example.com",
    "avatar": "https://avatars.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg",
    "balance": 1000,
    "registeredAt": "2026-11-27T14:00:00.000Z",
    "stats": {
      "casesOpened": 0,
      "totalDropValue": 0,
      "bestDrop": null
    }
  },
  "token": "<jwt>",
  "refreshToken": "<refresh_jwt>"
}
```

---

### `POST /api/auth/login`
Вход в систему.

Демо-аккаунт в сидах: `player@goldendrop.io` / `password123`.

**Тело запроса:**
```json
{
  "email": "player@goldendrop.io",
  "password": "password123"
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "user": { ... },
  "token": "<jwt>",
  "refreshToken": "<refresh_jwt>"
}
```

---

### `POST /api/auth/refresh`
Обновление access-токена.

**Тело запроса** (или `Authorization: Bearer <refreshToken>`):
```json
{
  "refreshToken": "<refresh_jwt>"
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "user": { ... },
  "token": "<new_jwt>",
  "refreshToken": "<new_refresh_jwt>"
}
```

---

### `GET /api/auth/me`
🔒 Требует авторизации. Возвращает профиль текущего пользователя.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "user": { ... }
}
```

---

## 3. Кейсы (`/api/cases`)

### `GET /api/cases`
Получение списка всех кейсов.

**Query-параметры (опционально):**
- `category`: `all` | `standard` | `premium` | `special`
- `priceRange`: `cheap` (`<= 400`) | `medium` (`401..1000`) | `expensive` (`> 1000`)
- `search`: поиск по названию

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "gamma-case",
      "name": "Gamma Case",
      "image": "/images/cases/gamma.png",
      "price": 499,
      "category": "standard",
      "isNew": false,
      "isHot": true,
      "discount": null,
      "contents": [
        {
          "skinId": "ak47-wasteland-rebel",
          "name": "AK-47 | Wasteland Rebel",
          "weapon": "AK-47",
          "category": "rifle",
          "rarity": "RESTRICTED",
          "image": "/images/skins/ak47-wasteland.png",
          "collection": "Gamma Case Collection",
          "minPrice": 500,
          "maxPrice": 1800
        }
      ]
    }
  ]
}
```

---

### `GET /api/cases/:id`
Детальная информация о кейсе и его содержимом.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": { ... }
}
```

---

### `POST /api/cases/:id/open`
🔒 Требует авторизации. Открытие одного кейса.
- Атомарно списывает стоимость кейса с баланса.
- Выбирает скин по весам редкостей CS2 (`CONSUMER`, `INDUSTRIAL`, `MILSPEC`, `RESTRICTED`, `CLASSIFIED`, `COVERT`, `GOLD`), генерирует `condition`, `float`, `pattern`, `statTrak`, `price`.
- Добавляет предмет в `inventory_items`, записывает транзакции (`case_open`, `case_drop`), добавляет запись в `live_drops`, обновляет статистику пользователя.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "wonSkin": {
    "id": "inv-1234abcd",
    "skin": {
      "id": "ak47-vulcan",
      "name": "AK-47 | Vulcan",
      "weapon": "AK-47",
      "category": "rifle",
      "image": "/images/skins/ak47-vulcan.png",
      "rarity": "RESTRICTED",
      "collection": "Revolution Case Collection"
    },
    "condition": "MW",
    "conditionFull": "Minimal Wear",
    "float": 0.0834,
    "pattern": 245,
    "statTrak": false,
    "price": 1200,
    "obtainedAt": "2026-11-27T14:00:00.000Z",
    "source": "Revolution Case",
    "isListed": false,
    "listingId": null
  },
  "newBalance": 14951,
  "data": {
    "wonSkin": { ... },
    "newBalance": 14951
  }
}
```

---

### `POST /api/cases/:id/open-multi`
🔒 Требует авторизации. Мультиоткрытие кейса (от 1 до 10 штук).

**Тело запроса:**
```json
{
  "count": 3
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "wonSkins": [ ... ],
  "totalValue": 3450,
  "newBalance": 13953,
  "data": {
    "wonSkins": [ ... ],
    "totalValue": 3450,
    "newBalance": 13953
  }
}
```

---

## 4. Инвентарь (`/api/inventory`)

### `GET /api/inventory`
🔒 Требует авторизации. Список скинов в инвентаре пользователя.

**Query-параметры (опционально):**
- `weapon`: название оружия (или `all`)
- `rarity`: одна или несколько редкостей через запятую (`RESTRICTED,COVERT`)
- `condition`: одно или несколько состояний через запятую (`FN,MW,FT`)
- `minPrice`, `maxPrice`: диапазон цены
- `statTrak`: `true` | `false`
- `search`: поиск по названию скина
- `sort`: `date_desc` (по умолчанию) | `price_asc` | `price_desc` | `rarity_desc` | `name_asc` | `name_desc`
- `page`: номер страницы (по умолчанию `1`)
- `perPage`: элементов на странице (по умолчанию `20`, макс `100`)

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": [ ... ],
  "totalValue": 11600,
  "pagination": {
    "page": 1,
    "perPage": 20,
    "total": 3,
    "totalPages": 1
  }
}
```

---

### `GET /api/inventory/:id`
🔒 Требует авторизации. Детали конкретного предмета в инвентаре.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": { ... }
}
```

---

### `POST /api/inventory/:id/sell`
🔒 Требует авторизации. Мгновенная продажа скина из инвентаря системе за 85% от текущей стоимости (`isListed` должен быть `false`).

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "soldPrice": 1020,
  "newBalance": 16470,
  "data": {
    "itemId": "inv-001",
    "soldPrice": 1020,
    "newBalance": 16470
  },
  "message": "Скин продан за 1020 монет"
}
```

---

### `POST /api/inventory/trade-up`
🔒 Требует авторизации. Контракт обмена: принимает ровно 10 уникальных предметов одной редкости (кроме `COVERT` и `GOLD`), не выставленных на маркетплейс, удаляет их и выдаёт 1 случайный скин следующей редкости.

**Тело запроса:**
```json
{
  "inventoryItemIds": ["inv-1", "inv-2", "...", "inv-10"]
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "wonSkin": { ... },
  "data": {
    "wonSkin": { ... }
  },
  "message": "Контракт выполнен! Получен скин ..."
}
```

---

## 5. Маркетплейс (`/api/market`)

### `GET /api/market`
Список лотов на маркетплейсе (публичный, при наличии токена поддерживает `myListings=true`).

**Query-параметры (опционально):**
- `search`: поиск по названию скина
- `category`: категории оружия через запятую (`rifle,pistol`)
- `weapon`: конкретное оружие (или `all`)
- `rarity`: редкости через запятую
- `condition`: состояния через запятую
- `minPrice`, `maxPrice`: диапазон цены
- `statTrak`: `true` | `false`
- `myListings`: `true` (требует авторизации — возвращает все лоты пользователя, включая проданные/снятые)
- `sort`: `date_desc` (по умолчанию) | `price_asc` | `price_desc` | `float_asc` | `popular`
- `page`, `perPage`: пагинация

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "listing-001",
      "seller": {
        "id": "usr-042",
        "username": "CS_Trader",
        "avatar": "https://avatars.steamstatic.com/..."
      },
      "skin": {
        "id": "ak47-vulcan",
        "name": "AK-47 | Vulcan",
        "weapon": "AK-47",
        "category": "rifle",
        "image": "/images/skins/ak47-vulcan.png",
        "rarity": "RESTRICTED",
        "condition": "MW",
        "conditionFull": "Minimal Wear",
        "float": 0.0834,
        "statTrak": false,
        "pattern": 245
      },
      "price": 1150,
      "status": "active",
      "listedAt": "2026-11-14T15:00:00Z",
      "views": 42
    }
  ],
  "pagination": {
    "page": 1,
    "perPage": 20,
    "total": 7,
    "totalPages": 1
  }
}
```

---

### `GET /api/market/:id`
Детали конкретного лота (увеличивает счётчик `views` на `1`).

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": { ... }
}
```

---

### `POST /api/market/sell`
🔒 Требует авторизации. Выставление предмета из инвентаря на продажу.

**Тело запроса:**
```json
{
  "inventoryItemId": "inv-001",
  "price": 1200
}
```

**Ответ (`201 Created`):**
```json
{
  "success": true,
  "data": { ... },
  "message": "Скин выставлен на продажу"
}
```

---

### `POST /api/market/buy/:id`
🔒 Требует авторизации. Покупка лота на маркетплейсе.
- Списывает `price` у покупателя.
- Начисляет `price - 5%` комиссии продавцу.
- Передаёт предмет в инвентарь покупателя, обновляет статус лота на `sold`, записывает транзакции (`market_buy`, `market_sell`) и точку в `price_history`.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "newBalance": 14300,
  "data": {
    "item": { ... },
    "newBalance": 14300
  },
  "message": "Скин успешно куплен!"
}
```

---

### `DELETE /api/market/:id`
🔒 Требует авторизации. Снятие собственного активного лота с продажи (возвращает предмет в доступный инвентарь).

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "message": "Лот снят с продажи"
}
```

---

### `GET /api/market/price-history/:skinId`
История цен по `skinId`.

**Query-параметры:**
- `period`: `7d` | `30d` (по умолчанию) | `all`

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "history": [
      { "price": 1120, "date": "2026-11-20T10:00:00.000Z" }
    ],
    "stats": {
      "avg": 1150,
      "min": 1035,
      "max": 1265
    }
  }
}
```

---

## 6. Пользователь и кошелёк (`/api/user`)

Все эндпоинты этого раздела 🔒 требуют авторизации.

### `GET /api/user/profile`
Получение профиля пользователя со статистикой.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "user": { ... },
  "data": { ... }
}
```

---

### `PUT /api/user/profile`
Обновление `username` и/или `avatar`.

**Тело запроса:**
```json
{
  "username": "NewNick",
  "avatar": "https://example.com/avatar.png"
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "user": { ... },
  "data": { ... }
}
```

---

### `GET /api/user/balance`
Текущий баланс пользователя.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "balance": 15450,
  "data": {
    "balance": 15450
  }
}
```

---

### `POST /api/user/deposit`
Пополнение баланса (от `1` до `1 000 000` монет за раз).

**Тело запроса:**
```json
{
  "amount": 1000,
  "method": "card"
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "balance": 16450,
  "data": {
    "balance": 16450,
    "transaction": {
      "id": "txn-abcd1234",
      "type": "deposit",
      "amount": 1000,
      "balanceAfter": 16450,
      "description": "Пополнение баланса",
      "metadata": { "method": "card" },
      "createdAt": "2026-11-27T14:05:00.000Z"
    }
  }
}
```

---

### `GET /api/user/transactions`
История транзакций пользователя.

**Query-параметры (опционально):**
- `type`: `all` | `deposit` | `case_open` | `case_drop` | `market_buy` | `market_sell` | `market_cancel` | `quick_sell` | `promo_redeem` | `daily_bonus` | `trade_up`
- `period`: `7d` | `30d` | `all`
- `page`, `perPage`: пагинация

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": [ ... ],
  "pagination": {
    "page": 1,
    "perPage": 20,
    "total": 3,
    "totalPages": 1
  }
}
```

---

### `POST /api/user/daily-bonus`
🔒 Требует авторизации. Получение ежедневного бонуса (`100` монет раз в 24 часа). При повторном запросе раньше срока возвращает `400 DAILY_BONUS_COOLDOWN` с полями `nextAvailableAt` и `remainingMs`.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "reward": 100,
  "balance": 16550,
  "nextAvailableAt": "2026-11-28T14:05:00.000Z",
  "data": {
    "reward": 100,
    "balance": 16550,
    "nextAvailableAt": "2026-11-28T14:05:00.000Z"
  }
}
```

---

## 7. Промокоды (`/api/promo`)

### `POST /api/promo/redeem`
🔒 Требует авторизации. Активация промокода (сиды: `WELCOME500`, `GOLDENDROP`, `CS2LAUNCH`).

**Тело запроса:**
```json
{
  "code": "WELCOME500"
}
```

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "reward": 500,
  "balance": 17050,
  "data": {
    "code": "WELCOME500",
    "reward": 500,
    "balance": 17050,
    "transaction": { ... }
  }
}
```

---

## 8. Лайв-дропы и статистика (`/api`)

### `GET /api/drops/stream`
Server-Sent Events (SSE) поток новых дропов в реальном времени.
- При подключении отправляет `event: connected` с JSON `{"status":"ok","onlineUsers":1}`.
- При каждом открытии кейса (`POST /api/cases/:id/open` и `open-multi`) отправляет `event: drop` с объектом в формате Live Drop.
- Каждые 25 секунд отправляет heartbeat `: ping`.

### `GET /api/drops/live`
Последние 20 дропов из кейсов для бегущей строки.

### `GET /api/drops/best`
Топ-10 самых дорогих дропов за последние 7 дней.

**Формат элемента дропа:**
```json
{
  "id": "drop-001",
  "user": {
    "username": "PremiumDrops",
    "avatar": "https://avatars.steamstatic.com/..."
  },
  "skin": {
    "id": "awp-dragon-lore",
    "name": "AWP | Dragon Lore",
    "image": "/images/skins/awp-dragon-lore.png",
    "rarity": "COVERT",
    "condition": "FN"
  },
  "caseName": "Gold Case",
  "price": 25000,
  "droppedAt": "2026-11-18T14:35:00Z"
}
```

### `GET /api/stats`
Общая статистика платформы.

**Ответ (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "casesOpened": 189,
    "marketListings": 7,
    "registeredUsers": 5,
    "onlineUsers": 57
  }
}
```

---

## 9. Апгрейдер скинов (`/api/upgrade`)

### `GET /api/upgrade/targets`
Список доступных целевых скинов из каталога.
- **Query-параметры:** `minPrice`, `maxPrice`, `basePrice`, `multiplier`, `rarity`, `search`, `limit` (до 200).
- **Ответ (`200 OK`):** `{ "success": true, "targets": [...] }`

### `POST /api/upgrade`
🔒 Требует авторизации. Rate limit: 60/мин.
- **Тело запроса:**
  ```json
  {
    "itemIds": ["inv-123"],
    "multiplier": 2
  }
  ```
  *(Вместо `multiplier` (`1.5 | 2 | 5 | 10`) можно передать `targetSkinId`.)*
- Атомарно сжигает поставленные скины, рассчитывает шанс с учётом 5% house edge (ограничен `1%..80%`), при победе выдаёт целевой скин (`source: "Upgrade"`) и записывает транзакцию `upgrade`.
- **Ответ (`200 OK`):** `{ "success": true, "won": true, "chance": 47.5, "roll": 23.1, "inputValue": 500, "targetPrice": 1000, "item": { ... } }`

---

## 10. Кейс-баттлы (`/api/battles`)

### `GET /api/battles`
Список баттлов. Query-параметры: `status` (`waiting` | `finished`), `limit`.

### `POST /api/battles`
🔒 Требует авторизации. Создание комнаты кейс-баттла.
- **Тело запроса:** `{ "mode": "1v1", "caseIds": ["fracture-case"] }` (`mode`: `1v1` или `1v1v1`).
- Списывает `entryCost` с баланса создателя.

### `POST /api/battles/:id/join`
🔒 Требует авторизации. Присоединение к ожидающему баттлу (списывает `entryCost`).

### `POST /api/battles/:id/start`
🔒 Требует авторизации (только создатель). Запускает баттл.
- **Тело запроса (опционально):** `{ "fillWithBots": true }` (по умолчанию `true` — заполняет свободные слоты ботами).
- Разыгрывает все раунды, определяет победителя по максимальной сумме дропа и зачисляет все выпавшие скины победителю (`source: "Case Battle"`).

---

## 11. Админ-панель (`/api/admin`)

🔒 Все эндпоинты требуют авторизации и роли `admin` (иначе возвращают `403 FORBIDDEN`).

- **Кейсы:**
  - `GET /api/admin/cases` — список всех кейсов
  - `POST /api/admin/cases` — создание кейса
  - `PATCH /api/admin/cases/:id` — обновление кейса
  - `DELETE /api/admin/cases/:id` — удаление кейса
- **Промокоды:**
  - `GET /api/admin/promo` — список промокодов
  - `POST /api/admin/promo` — создание промокода
  - `PATCH /api/admin/promo/:id` — обновление промокода
  - `DELETE /api/admin/promo/:id` — удаление промокода
- **Пользователи:**
  - `POST /api/admin/users/:id/balance` — корректировка баланса (`{ "amount": 500, "mode": "add" | "set", "reason": "..." }`)

---

## 12. OpenAPI / Swagger документация (`/api`)

- `GET /api/openapi.json` — OpenAPI 3.0.3 спецификация всех эндпоинтов.
- `GET /api/docs` — интерактивный Swagger UI (поддерживает авторизацию по Bearer-токену).

---

## 13. Таблица лидеров (`/api/leaderboard`)

### `GET /api/leaderboard`
Публичный рейтинг игроков (без email и чувствительных данных).
- **Query-параметры:** `sort` (`inventory_value` | `cases_opened` | `best_drop`), `limit` (до 100, по умолчанию 20).
- **Ответ (`200 OK`):** `{ "success": true, "sort": "inventory_value", "leaderboard": [{ "rank": 1, "id": "...", "username": "...", "avatar": "...", "casesOpened": 10, "totalDropValue": 5000, "inventoryValue": 3200, "bestDrop": { ... } }] }`

---

## 14. Уведомления (`/api/notifications`)

### `GET /api/notifications`
🔒 Требует авторизации. Возвращает список уведомлений пользователя и `unreadCount`.
Уведомления создаются автоматически при продаже скина на маркетплейсе (`market_sell`), победе в кейс-баттле (`battle_win`) и активации промокода (`promo_redeem`).

### `PATCH /api/notifications/read`
🔒 Требует авторизации. Отмечает уведомления прочитанными (`{ "ids": ["..."] }` или все непрочитанные, если `ids` не передан).

---

## 15. Health-метрики и бэкап SQLite

- `GET /api/health/details` — возвращает `uptimeSeconds`, `usersCount`, `casesCount`, `activeListingsCount`, `dbSizeBytes`.
- `npm run backup` — создаёт безопасный снапшот `goldendrop.db` в папке `backups/` через `VACUUM INTO`.

---

## 16. JWT Refresh Rotation и Logout

- `POST /api/auth/refresh` — проверяет `refreshToken` по таблице `refresh_tokens`, отзывает старый токен и выдаёт новую пару `{ token, refreshToken }`. При повторном использовании отозванного токена возвращает `401 TOKEN_REVOKED`.
- `POST /api/auth/logout` — отзывает переданный `refreshToken`.

---

## 17. Достижения (`/api/achievements`)

- `GET /api/achievements` 🔒 — список достижений с текущим прогрессом пользователя (`unlocked`, `claimed`).
- `POST /api/achievements/:id/claim` 🔒 — получение награды монетами за выполненное достижение.

---

## 18. Реферальная система (`/api/referrals`)

- `POST /api/auth/register` — поддерживает опциональное поле `referralCode` (бонус +200 новичку и +300 пригласившему).
- `GET /api/referrals` 🔒 — возвращает `{ referralCode, invitedCount, totalEarned }`.

---

## 19. Provably Fair (`/api/fairness`)

- `GET /api/fairness` 🔒 — возвращает `{ serverSeedHash, clientSeed, nonce }`.
- `PUT /api/fairness/client-seed` 🔒 — обновляет `clientSeed`.
- `POST /api/fairness/verify` — проверяет детерминированный SHA-256 ролл по `{ serverSeed, clientSeed, nonce }`.

---

## 20. Стрим кейс-баттлов в реальном времени (`/api/battles/stream`)

- `GET /api/battles/stream` — SSE-поток событий кейс-баттлов. Поддерживает опциональный query-параметр `?battleId=<id>` для фильтрации событий конкретной комнаты.
- События:
  - `connected` — `{ status: "ok", battleId }`
  - `battle_created` — `{ battleId, battle }`
  - `battle_joined` — `{ battleId, participant, battle }`
  - `battle_round` — `{ battleId, round, caseId, caseName, rolls }`
  - `battle_finished` — `{ battleId, winnerId, totalPot, battle }`

---

## 21. Аудит-логи администратора (`/api/admin/audit-logs`)

- `GET /api/admin/audit-logs` 🔒 (admin) — возвращает историю действий администраторов (`case_create`, `case_update`, `case_delete`, `promo_create`, `promo_update`, `promo_delete`, `balance_adjust`).
- Query-параметры: `page` (по умолчанию `1`), `limit` (по умолчанию `20`, макс `100`), `action` (опциональный фильтр по типу действия).

---

## 22. Запуск в Docker

```bash
docker compose up -d --build
```

Бэкенд будет доступен на `http://localhost:3001/api`, база данных SQLite сохраняется в томе `./data:/app/data`.
