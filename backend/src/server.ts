import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env, logger } from './config/env';
import { connectDatabase } from './config/db';
import { seedFoundationData } from './core/seedFoundation';
import { seedPhase2Data } from './core/seedPhase2';
import { seedPhase3Data } from './core/seedPhase3';
import { seedPhase4Data } from './core/seedPhase4';
import { seedPhase5and6Data } from './core/seedPhase5and6';
import { SimulationClock } from './models/SimulationClock';
import { foundationRouter } from './routes/foundationRoutes';
import { phase2Router } from './routes/phase2Routes';
import { phase3Router } from './routes/phase3Routes';
import { phase4Router } from './routes/phase4Routes';
import { phase5and6Router } from './routes/phase5and6Routes';
import { autopilotRouter } from './routes/autopilotRoutes';
import { fleetRouter } from './routes/fleetRoutes';
import { financeRouter } from './routes/financeRoutes';
import { assistantRouter } from './routes/assistantRoutes';
import { occDesksRouter } from './routes/occDesksRoutes';
import { customerCoreRouter } from './routes/customerCoreRoutes';

export function createApp() {
  const app = express();

  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(
    cors({
      origin: (origin, cb) => {
        const isLocal = /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin ?? '');
        const allowed = !origin || env.corsOrigins.includes(origin) || (!env.isProduction && isLocal);
        cb(null, allowed);
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.use((_req, res, next) => {
    if (env.isProduction && env.productionConfigErrors.length > 0) {
      res.status(503).json({
        error: 'Backend production configuration is incomplete.',
        missingSettings: env.productionConfigErrors,
      });
      return;
    }
    next();
  });

  app.use((_req, _res, next) => {
    if (env.isTest) {
      next();
      return;
    }
    ensureInitialized()
      .then(() => next())
      .catch((err) => next(err));
  });

  app.get('/', (_req, res) => {
    res.json({
      service: 'Bharat Airlines 2.0 API',
      phase: 'PHASE_1_FOUNDATION',
      apiPrefix: '/api/v1',
    });
  });

  app.use('/api/v1', foundationRouter);
  app.use('/api/v1', phase2Router);
  app.use('/api/v1', phase3Router);
  app.use('/api/v1', phase4Router);
  app.use('/api/v1', phase5and6Router);
  app.use('/api/v1', autopilotRouter);
  app.use('/api/v1', fleetRouter);
  app.use('/api/v1', financeRouter);
  app.use('/api/v1', assistantRouter);
  app.use('/api/v1', occDesksRouter);
  app.use('/api/v1', customerCoreRouter);

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    logger.error({ err }, 'Unhandled backend error');
    res.status(500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

let initPromise: Promise<void> | null = null;

function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      if (env.productionConfigErrors.length > 0) {
        throw new Error(`Production backend configuration is incomplete: ${env.productionConfigErrors.join(', ')}`);
      }
      await connectDatabase();
      await seedFoundationData();
      const clock = await SimulationClock.findOne({ singletonKey: 'GLOBAL_CLOCK' }).select('notes').lean();
      if (clock?.notes !== 'DAY_ZERO_RESET' && clock?.notes !== 'AIRLINE_STARTED') {
        await seedPhase2Data();
        await seedPhase3Data();
        await seedPhase4Data();
        await seedPhase5and6Data();
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

const app = createApp();

async function bootstrap() {
  await ensureInitialized();
  if (!process.env.VERCEL) {
    app.listen(env.port, () => {
      logger.info(`Bharat Airlines 2.0 Backend listening on http://localhost:${env.port}`);
    });
  }
}

if (!env.isTest && !process.env.VERCEL) {
  bootstrap().catch((err) => {
    logger.error({ err }, 'Failed to start Bharat Airlines 2.0 Backend');
    process.exit(1);
  });
}

export default app;
