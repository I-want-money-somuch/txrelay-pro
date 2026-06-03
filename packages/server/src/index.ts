import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { createServer } from 'node:http';
import 'dotenv/config';
import { runMigrations } from './db/migrations.js';
import { closeDb } from './db/connection.js';
import { relayRouter } from './routes/relay.js';
import { authRouter } from './routes/auth.js';
import { billingRouter } from './routes/billing.js';
import { adminRouter } from './routes/admin.js';
import { webhookRouter } from './routes/webhooks.js';
import { crosschainRouter } from './routes/crosschain.js';
import { telegramRouter } from './routes/telegram.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { requestLogger } from './middleware/logger.js';
import { metricsMiddleware, metricsHandler } from './services/metrics.js';
import { wsService } from './services/websocket.js';

runMigrations();

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN || 'http://localhost:5173', credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(requestLogger);
app.use(metricsMiddleware);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', version: '1.0.0', uptime: process.uptime(), timestamp: Date.now(), database: 'connected', wsClients: wsService.getClientCount() });
});

app.get('/metrics', metricsHandler);

app.use('/api/v1/relay', relayRouter);
app.use('/api/v1/auth', authRouter);
app.use('/api/v1/billing', billingRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/webhooks', webhookRouter);
app.use('/api/v1/crosschain', crosschainRouter);
app.use('/api/v1/telegram', telegramRouter);

app.use(notFoundHandler);
app.use(errorHandler);

const httpServer = createServer(app);
wsService.init(httpServer);

const server = httpServer.listen(PORT, () => {
  console.log(`🚀 TxRelay Pro on http://localhost:${PORT}`);
  console.log(`📡 API: http://localhost:${PORT}/api/v1`);
  console.log(`📊 Metrics: http://localhost:${PORT}/metrics`);
  console.log(`🔌 WebSocket: ws://localhost:${PORT}/ws`);
  console.log(`💚 Health: http://localhost:${PORT}/health`);
});

process.on('SIGTERM', () => {
  server.close(() => { closeDb(); process.exit(0); });
});

export default app;
