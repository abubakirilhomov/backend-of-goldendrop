import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config/env.js';
import { seedIfEmpty } from './db/seed.js';
import authRoutes from './routes/auth.routes.js';
import casesRoutes from './routes/cases.routes.js';
import inventoryRoutes from './routes/inventory.routes.js';
import marketRoutes from './routes/market.routes.js';
import userRoutes from './routes/user.routes.js';
import dropsRoutes from './routes/drops.routes.js';
import promoRoutes from './routes/promo.routes.js';
import upgradeRoutes from './routes/upgrade.routes.js';
import battlesRoutes from './routes/battles.routes.js';
import adminRoutes from './routes/admin.routes.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

export function createApp() {
  seedIfEmpty();

  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: config.corsOrigin.split(',').map((s) => s.trim()),
      credentials: true,
    })
  );
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan('dev'));
  }
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'GOLDEN-DROP API',
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/cases', casesRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/market', marketRoutes);
  app.use('/api/user', userRoutes);
  app.use('/api/promo', promoRoutes);
  app.use('/api/upgrade', upgradeRoutes);
  app.use('/api/battles', battlesRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', dropsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`GOLDEN-DROP backend listening on http://localhost:${config.port}`);
  });
}
