# 📋 Задачи для бэкенда (Малик)

> **Репозиторий:** `backend-of-goldendrop` (`http://localhost:3001/api`)
> **Документация API:** `API.md` | **Swagger:** `http://localhost:3001/api/docs`
> **Исполнитель:** Малик (с AI-агентом)
> **Общий трекер команды:** `GOLDEN-DROP/docs/task.md` (Фаза 11)

---

## ✅ Принятые задачи

- **Фаза 8 (`TASK-801`–`TASK-805`):** Quick Sell, SSE-стрим дропов, промокоды, дейли-бонус, Trade-Up, rate limit, автотесты
- **Фаза 9 (`TASK-806`–`TASK-809`):** фикс `--experimental-sqlite`, Skin Upgrader, Case Battles, Admin API
- **Фаза 10 (`TASK-810`–`TASK-813`):** OpenAPI `/api/docs`, Leaderboard, Notifications, Health/Backup (11/11 тестов)

---

## 📋 Текущие задачи (Фаза 11)

### TASK-814 [Малик]: JWT Refresh Rotation и Logout (`POST /api/auth/logout`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🔴 HIGH
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить таблицу `refresh_tokens` в SQLite (хранение хеша токена, `user_id`, `expires_at`, `revoked_at`)
  - [ ] Реализовать ротацию: при `POST /api/auth/refresh` старый `refreshToken` отзывается, выдаётся новая пара
  - [ ] Реализовать `POST /api/auth/logout` (отзыв `refreshToken`)
  - [ ] Обновить OpenAPI (`openapi.js`), `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-815 [Малик]: Система достижений и квестов (`/api/achievements`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟡 MEDIUM
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить таблицы `achievements` и `user_achievements` с сидами (первый кейс, 10 кейсов, первая покупка на маркете, победа в баттле, первый апгрейд)
  - [ ] Реализовать `GET /api/achievements` (прогресс пользователя и статус получения) и `POST /api/achievements/:id/claim` (награда монетами)
  - [ ] Обновить OpenAPI, `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-816 [Малик]: Реферальная система (`/api/referrals`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟡 MEDIUM
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить `referral_code` и `referred_by` в `users`
  - [ ] Поддержать `referralCode` при `POST /api/auth/register` (бонус новичку и пригласившему)
  - [ ] Реализовать `GET /api/referrals` (свой код, кол-во приглашённых, суммарный заработок)
  - [ ] Обновить OpenAPI, `API.md` и добавить тест в `tests/api.test.js`

---

### TASK-817 [Малик]: Provably Fair для кейсов и апгрейдов (`/api/fairness`)
- **Статус:** 📋 BACKLOG
- **Приоритет:** 🟢 LOW
- **Исполнитель:** Малик (с AI-агентом)
- **Прогресс:**
  - [ ] Добавить `serverSeed` (хешированный в публичном ответе), `clientSeed` и `nonce` для пользователя
  - [ ] Реализовать `GET /api/fairness`, `PUT /api/fairness/client-seed` и `POST /api/fairness/verify` (проверка ролла по SHA-256)
  - [ ] Обновить OpenAPI, `API.md` и добавить тест в `tests/api.test.js`
