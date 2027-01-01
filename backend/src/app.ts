import express, { Express, Request, Response, NextFunction } from 'express';
import 'express-async-errors';
import mongoose from 'mongoose';
import cors, { CorsOptions } from 'cors';
import path from 'path';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const morgan = require('morgan');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mongoSanitize = require('express-mongo-sanitize');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const xss = require('xss-clean');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const swaggerUi = require('swagger-ui-express');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const swaggerJSDoc = require('swagger-jsdoc');

import { attachRequestId, sendError } from './middleware/v1Auth';
import { pingDatabase } from './db/mongo';
import { isSmtpConfigured, sendMail } from './services/mailer';
import { createV1AuthRouter, type AuthRouterDeps } from './routes/v1/auth';
import { createV1WorkspacesRouter } from './routes/v1/workspaces';
import { createV1DemoRouter } from './routes/v1/demo';
import { createV1AccountsRouter } from './routes/v1/accounts';
import { createV1TransactionsRouter } from './routes/v1/transactions';
import { createV1MerchantsRouter } from './routes/v1/merchants';
import { createV1RulesRouter } from './routes/v1/rules';
import { createV1ImportsRouter } from './routes/v1/imports';
import { createV1ContactsRouter } from './routes/v1/contacts';
import { createV1NetWorthRouter } from './routes/v1/netWorth';
import { createV1AttachmentsRouter } from './routes/v1/attachments';
import { createV1BudgetsRouter } from './routes/v1/budgets';
import { createV1GoalsRouter } from './routes/v1/goals';
import { createV1SchedulesRouter } from './routes/v1/schedules';
import { createV1CreditLoansRouter } from './routes/v1/creditLoans';
import { createV1CalendarRouter } from './routes/v1/calendar';
import { createV1CycleCloseRouter } from './routes/v1/cycleClose';
import { createV1ForecastsRouter } from './routes/v1/forecasts';
import { createV1ReportsRouter } from './routes/v1/reports';
import { createV1InboxRouter } from './routes/v1/inbox';
import { createV1AssistantRouter } from './routes/v1/assistant';
import { createV1SyncRouter } from './routes/v1/sync';
import { createV1BackupsRouter } from './routes/v1/backups';
import { createV1NotificationsRouter } from './routes/v1/notifications';

export interface AppFactoryOptions {
  clock?: () => Date;
  disableRateLimit?: boolean;
  disableLogging?: boolean;
  authDeps?: AuthRouterDeps;
}

export function createApp(options: AppFactoryOptions = {}): Express {
  const app = express();
  app.set('trust proxy', 1);
  const clock = options.clock ?? (() => new Date());

  if (!options.disableLogging && process.env.NODE_ENV !== 'test') {
    app.use(morgan('combined'));
  }

  app.use(mongoSanitize());
  app.use(xss());

  const vercelOrigin =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL}`
      : undefined;

  const allowedOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean)
    : process.env.FRONTEND_URL
      ? [process.env.FRONTEND_URL]
      : vercelOrigin
        ? [vercelOrigin]
        : ['http://localhost:3000', 'http://localhost:5173'];

  const corsOptions: CorsOptions = {
    origin: allowedOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Idempotency-Key'],
    exposedHeaders: ['Content-Disposition'],
  };

  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));

  app.use('/api/v1/attachments', express.json({ limit: '4mb' }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(helmet());

  if (!options.disableRateLimit && process.env.NODE_ENV !== 'test') {
    app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 100 }));
  }

  app.use('/images', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    next();
  });

  app.use(
    '/images',
    cors(corsOptions),
    express.static(path.resolve(__dirname, '../assets/images'))
  );

  app.use(attachRequestId);

  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'private, no-store');
    next();
  });

  app.get('/api/health', async (_req: Request, res: Response) => {
    const ok = await pingDatabase();
    return res.status(ok ? 200 : 503).json({ ok });
  });

  // Versioned v1 routes
  app.use(
    '/api/v1/auth',
    createV1AuthRouter({
      clock,
      ...(isSmtpConfigured() ? { sendMail } : {}),
      ...options.authDeps,
    })
  );
  app.use('/api/v1/workspaces', createV1WorkspacesRouter());
  app.use('/api/v1/demo', createV1DemoRouter());
  app.use('/api/v1/accounts', createV1AccountsRouter());
  app.use('/api/v1/transactions', createV1TransactionsRouter());
  app.use('/api/v1/merchants', createV1MerchantsRouter());
  app.use('/api/v1/rules', createV1RulesRouter());
  app.use('/api/v1/imports', createV1ImportsRouter());
  app.use('/api/v1/contacts', createV1ContactsRouter());
  app.use('/api/v1/net-worth', createV1NetWorthRouter());
  app.use('/api/v1/attachments', createV1AttachmentsRouter());
  app.use('/api/v1/budgets', createV1BudgetsRouter());
  app.use('/api/v1/goals', createV1GoalsRouter());
  app.use('/api/v1/schedules', createV1SchedulesRouter());
  app.use('/api/v1/credit-loans', createV1CreditLoansRouter());
  app.use('/api/v1/calendar', createV1CalendarRouter());
  app.use('/api/v1/cycle-closes', createV1CycleCloseRouter());
  app.use('/api/v1/forecasts', createV1ForecastsRouter());
  app.use('/api/v1/reports', createV1ReportsRouter());
  app.use('/api/v1/inbox', createV1InboxRouter());
  app.use('/api/v1/assistant', createV1AssistantRouter());
  app.use('/api/v1/sync', createV1SyncRouter());
  app.use('/api/v1/backups', createV1BackupsRouter());
  app.use('/api/v1/notifications', createV1NotificationsRouter());

  // Legacy route mounts preserved during local migration
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  app.use('/api/expenses', require('../routes/expenses'));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  app.use('/api/income', require('../routes/income'));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  app.use('/api/auth', require('../routes/auth'));

  app.use('/api', (req: Request, res: Response) => {
    return sendError(req, res, 404, 'NOT_FOUND', 'Unknown endpoint');
  });

  try {
    const swaggerSpec = swaggerJSDoc({
      definition: {
        openapi: '3.0.0',
        info: {
          title: 'SpendLog API',
          version: '1.0.0',
        },
      },
      apis: [path.resolve(__dirname, '../../routes/*.js')],
    });
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  } catch {
    // Continue without Swagger if unavailable in test environment
  }

  app.get('/', (_req: Request, res: Response) => {
    res.send('SpendLog API');
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'OK',
      timestamp: clock().toISOString(),
      mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
      environment: process.env.NODE_ENV || 'development',
    });
  });

  // Centralized error handler (redacts stack in production/test)
  app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    if (process.env.NODE_ENV === 'development') {
      console.error(err.stack);
    }
    res.status(err.status || 500).json({ message: err.message || 'Internal Server Error' });
  });

  return app;
}
