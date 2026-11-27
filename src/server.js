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
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

seedIfEmpty();

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: config.corsOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(morgan('dev'));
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
app.use('/api', dropsRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(config.port, () => {
  console.log(`GOLDEN-DROP backend listening on http://localhost:${config.port}`);
});
