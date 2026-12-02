const bearerSecurity = [{ bearerAuth: [] }];

function jsonBody(properties, required = []) {
  return {
    required: true,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required,
          properties,
        },
      },
    },
  };
}

function okResponse(description = 'Успешный ответ') {
  return {
    200: {
      description,
      content: { 'application/json': { schema: { type: 'object' } } },
    },
  };
}

export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'GOLDEN-DROP API',
    version: '1.0.0',
    description: 'REST API для платформы кейсов CS2, маркетплейса, апгрейдера, кейс-баттлов и админ-панели.',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
    },
  },
  paths: {
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Регистрация пользователя',
        requestBody: jsonBody(
          {
            username: { type: 'string', example: 'PlayerOne' },
            email: { type: 'string', example: 'player@example.com' },
            password: { type: 'string', example: 'password123' },
          },
          ['username', 'email', 'password']
        ),
        responses: { 201: { description: 'Пользователь создан' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Вход и получение JWT',
        requestBody: jsonBody(
          {
            email: { type: 'string', example: 'player@example.com' },
            password: { type: 'string', example: 'password123' },
          },
          ['email', 'password']
        ),
        responses: okResponse('Успешный вход'),
      },
    },
    '/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Текущий пользователь',
        security: bearerSecurity,
        responses: okResponse(),
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Обновление JWT пары (refresh rotation)',
        requestBody: jsonBody({ refreshToken: { type: 'string' } }, ['refreshToken']),
        responses: okResponse(),
      },
    },
    '/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Выход и отзыв refreshToken',
        requestBody: jsonBody({ refreshToken: { type: 'string' } }),
        responses: okResponse(),
      },
    },
    '/cases': {
      get: { tags: ['Cases'], summary: 'Список кейсов', responses: okResponse() },
    },
    '/cases/{id}': {
      get: {
        tags: ['Cases'],
        summary: 'Детали кейса и содержимое',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/cases/{id}/open': {
      post: {
        tags: ['Cases'],
        summary: 'Открыть 1 кейс',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/cases/{id}/open-multi': {
      post: {
        tags: ['Cases'],
        summary: 'Открыть несколько кейсов (2-5)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: jsonBody({ count: { type: 'integer', example: 3 } }, ['count']),
        responses: okResponse(),
      },
    },
    '/inventory': {
      get: { tags: ['Inventory'], summary: 'Инвентарь пользователя', security: bearerSecurity, responses: okResponse() },
    },
    '/inventory/stats': {
      get: { tags: ['Inventory'], summary: 'Статистика инвентаря', security: bearerSecurity, responses: okResponse() },
    },
    '/inventory/{id}/sell': {
      post: {
        tags: ['Inventory'],
        summary: 'Быстрая продажа скина (85%)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/inventory/trade-up': {
      post: {
        tags: ['Inventory'],
        summary: 'Контракт обмена (10 -> 1)',
        security: bearerSecurity,
        requestBody: jsonBody({ itemIds: { type: 'array', items: { type: 'string' } } }, ['itemIds']),
        responses: okResponse(),
      },
    },
    '/market': {
      get: { tags: ['Market'], summary: 'Список лотов на маркетплейсе', responses: okResponse() },
    },
    '/market/{id}': {
      get: {
        tags: ['Market'],
        summary: 'Детали лота',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/market/sell': {
      post: {
        tags: ['Market'],
        summary: 'Выставить скин на продажу',
        security: bearerSecurity,
        requestBody: jsonBody(
          { inventoryItemId: { type: 'string' }, price: { type: 'integer', example: 500 } },
          ['inventoryItemId', 'price']
        ),
        responses: { 201: { description: 'Лот создан' } },
      },
    },
    '/market/buy/{id}': {
      post: {
        tags: ['Market'],
        summary: 'Купить лот на маркетплейсе',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/market/cancel/{id}': {
      post: {
        tags: ['Market'],
        summary: 'Снять лот с продажи',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/upgrade/targets': {
      get: {
        tags: ['Upgrade'],
        summary: 'Список целевых скинов для апгрейда',
        parameters: [
          { name: 'basePrice', in: 'query', schema: { type: 'number' } },
          { name: 'multiplier', in: 'query', schema: { type: 'number' } },
          { name: 'minPrice', in: 'query', schema: { type: 'number' } },
          { name: 'maxPrice', in: 'query', schema: { type: 'number' } },
        ],
        responses: okResponse(),
      },
    },
    '/upgrade': {
      post: {
        tags: ['Upgrade'],
        summary: 'Выполнить апгрейд скинов',
        security: bearerSecurity,
        requestBody: jsonBody({
          itemIds: { type: 'array', items: { type: 'string' } },
          multiplier: { type: 'number', example: 2 },
          targetSkinId: { type: 'string' },
        }),
        responses: okResponse(),
      },
    },
    '/battles': {
      get: { tags: ['Battles'], summary: 'Список кейс-баттлов', responses: okResponse() },
      post: {
        tags: ['Battles'],
        summary: 'Создать кейс-баттл',
        security: bearerSecurity,
        requestBody: jsonBody(
          {
            mode: { type: 'string', enum: ['1v1', '1v1v1'], example: '1v1' },
            caseIds: { type: 'array', items: { type: 'string' }, example: ['fracture-case'] },
          },
          ['caseIds']
        ),
        responses: { 201: { description: 'Баттл создан' } },
      },
    },
    '/battles/{id}/join': {
      post: {
        tags: ['Battles'],
        summary: 'Присоединиться к баттлу',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/battles/{id}/start': {
      post: {
        tags: ['Battles'],
        summary: 'Запустить баттл',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: jsonBody({ fillWithBots: { type: 'boolean', default: true } }),
        responses: okResponse(),
      },
    },
    '/promo/redeem': {
      post: {
        tags: ['Promo'],
        summary: 'Активировать промокод',
        security: bearerSecurity,
        requestBody: jsonBody({ code: { type: 'string', example: 'WELCOME500' } }, ['code']),
        responses: okResponse(),
      },
    },
    '/user/profile': {
      get: { tags: ['User'], summary: 'Профиль пользователя', security: bearerSecurity, responses: okResponse() },
    },
    '/user/deposit': {
      post: {
        tags: ['User'],
        summary: 'Пополнение баланса',
        security: bearerSecurity,
        requestBody: jsonBody({ amount: { type: 'integer', example: 500 }, method: { type: 'string' } }, ['amount']),
        responses: okResponse(),
      },
    },
    '/user/daily-bonus': {
      post: { tags: ['User'], summary: 'Ежедневный бонус', security: bearerSecurity, responses: okResponse() },
    },
    '/user/transactions': {
      get: { tags: ['User'], summary: 'История транзакций', security: bearerSecurity, responses: okResponse() },
    },
    '/notifications': {
      get: { tags: ['Notifications'], summary: 'Список уведомлений', security: bearerSecurity, responses: okResponse() },
    },
    '/notifications/read': {
      patch: {
        tags: ['Notifications'],
        summary: 'Отметить уведомления прочитанными',
        security: bearerSecurity,
        requestBody: jsonBody({ ids: { type: 'array', items: { type: 'string' } } }),
        responses: okResponse(),
      },
    },
    '/leaderboard': {
      get: {
        tags: ['Leaderboard'],
        summary: 'Таблица лидеров',
        parameters: [
          {
            name: 'sort',
            in: 'query',
            schema: { type: 'string', enum: ['inventory_value', 'cases_opened', 'best_drop'] },
          },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
        ],
        responses: okResponse(),
      },
    },
    '/drops/live': {
      get: { tags: ['Drops & Health'], summary: 'Последние лайв-дропы', responses: okResponse() },
    },
    '/drops/best': {
      get: { tags: ['Drops & Health'], summary: 'Лучшие дропы за 7 дней', responses: okResponse() },
    },
    '/drops/stream': {
      get: { tags: ['Drops & Health'], summary: 'SSE поток лайв-дропов', responses: okResponse() },
    },
    '/battles/stream': {
      get: {
        tags: ['Battles'],
        summary: 'SSE поток событий кейс-баттлов (battle_created, battle_joined, battle_round, battle_finished)',
        parameters: [
          {
            name: 'battleId',
            in: 'query',
            required: false,
            schema: { type: 'string' },
          },
        ],
        responses: okResponse(),
      },
    },
    '/stats': {
      get: { tags: ['Drops & Health'], summary: 'Общая статистика платформы', responses: okResponse() },
    },
    '/health': {
      get: { tags: ['Drops & Health'], summary: 'Проверка работоспособности', responses: okResponse() },
    },
    '/health/details': {
      get: { tags: ['Drops & Health'], summary: 'Детальные метрики сервера и БД', responses: okResponse() },
    },
    '/admin/cases': {
      get: { tags: ['Admin'], summary: 'Список кейсов (admin)', security: bearerSecurity, responses: okResponse() },
      post: {
        tags: ['Admin'],
        summary: 'Создать кейс (admin)',
        security: bearerSecurity,
        requestBody: jsonBody({ name: { type: 'string' }, price: { type: 'integer' } }, ['name', 'price']),
        responses: { 201: { description: 'Кейс создан' } },
      },
    },
    '/admin/cases/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Обновить кейс (admin)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
      delete: {
        tags: ['Admin'],
        summary: 'Удалить кейс (admin)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/admin/promo': {
      get: { tags: ['Admin'], summary: 'Список промокодов (admin)', security: bearerSecurity, responses: okResponse() },
      post: {
        tags: ['Admin'],
        summary: 'Создать промокод (admin)',
        security: bearerSecurity,
        requestBody: jsonBody({ code: { type: 'string' }, reward: { type: 'integer' } }, ['code', 'reward']),
        responses: { 201: { description: 'Промокод создан' } },
      },
    },
    '/admin/promo/{id}': {
      patch: {
        tags: ['Admin'],
        summary: 'Обновить промокод (admin)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
      delete: {
        tags: ['Admin'],
        summary: 'Удалить промокод (admin)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/admin/users/{id}/balance': {
      post: {
        tags: ['Admin'],
        summary: 'Корректировка баланса пользователя (admin)',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: jsonBody({ amount: { type: 'integer' }, mode: { type: 'string', enum: ['add', 'set'] } }, ['amount']),
        responses: okResponse(),
      },
    },
    '/admin/audit-logs': {
      get: {
        tags: ['Admin'],
        summary: 'Аудит-логи действий администратора (admin)',
        security: bearerSecurity,
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'action', in: 'query', schema: { type: 'string' } },
        ],
        responses: okResponse(),
      },
    },
    '/achievements': {
      get: { tags: ['Achievements'], summary: 'Список достижений и прогресс', security: bearerSecurity, responses: okResponse() },
    },
    '/achievements/{id}/claim': {
      post: {
        tags: ['Achievements'],
        summary: 'Получить награду за достижение',
        security: bearerSecurity,
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: okResponse(),
      },
    },
    '/referrals': {
      get: { tags: ['Referrals'], summary: 'Реферальный код и статистика', security: bearerSecurity, responses: okResponse() },
    },
    '/fairness': {
      get: { tags: ['Fairness'], summary: 'Текущие сиды Provably Fair', security: bearerSecurity, responses: okResponse() },
    },
    '/fairness/client-seed': {
      put: {
        tags: ['Fairness'],
        summary: 'Обновить clientSeed',
        security: bearerSecurity,
        requestBody: jsonBody({ clientSeed: { type: 'string' } }, ['clientSeed']),
        responses: okResponse(),
      },
    },
    '/fairness/verify': {
      post: {
        tags: ['Fairness'],
        summary: 'Проверить ролл по SHA-256',
        requestBody: jsonBody(
          { serverSeed: { type: 'string' }, clientSeed: { type: 'string' }, nonce: { type: 'integer' } },
          ['serverSeed', 'clientSeed', 'nonce']
        ),
        responses: okResponse(),
      },
    },
  },
};
