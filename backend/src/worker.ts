import { connectDatabase } from './config/db';
import { logger } from './config/env';
import { runTick } from './core/tick';

const INTERVAL_MS = Number(process.env.WORKER_INTERVAL_MS || 30_000);

async function startWorker() {
  await connectDatabase();
  logger.info(`Bharat Airlines 2.0 Tick Worker started (interval=${INTERVAL_MS}ms)`);

  const execute = async () => {
    try {
      const result = await runTick();
      logger.info({ tickId: result.tickId, skipped: result.skipped, agentsRun: result.agentsRun.length, durationMs: result.durationMs }, 'Tick completed');
    } catch (err) {
      logger.error({ err }, 'Tick worker execution failed');
    }
  };

  await execute();
  setInterval(() => {
    void execute();
  }, INTERVAL_MS);
}

startWorker().catch((err) => {
  logger.error({ err }, 'Failed to start tick worker');
  process.exit(1);
});
