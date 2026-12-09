import { pino } from 'pino';
import { createApp } from './app.js';
import { systemClock } from './clock.js';
import { loadConfig } from './config.js';
import { connect } from './db/pool.js';
import { migrate } from './db/schema.js';
import { seedIfEmpty } from './db/seed.js';

const logger = pino();

function fail(err: unknown): never {
  logger.fatal({ err }, 'PolicyHub API failed to start');
  process.exit(1);
}

try {
  const config = loadConfig();
  if (config.isDevelopment) await migrate(config.db);
  const db = await connect(config.db);
  db.on('error', (err: unknown) => {
    logger.error({ err }, 'SQL Server pool error');
  });
  if (config.isDevelopment && (await seedIfEmpty(db, systemClock()))) logger.info('Seeded development data');

  const app = createApp({
    db,
    clock: systemClock,
    logger,
    corsOrigins: config.corsOrigins,
    swagger: config.isDevelopment,
  });
  const server = app.listen(config.port, (err) => {
    if (err) fail(err);
    else logger.info({ port: config.port, development: config.isDevelopment }, 'PolicyHub API listening');
  });

  const shutdown = () => {
    server.close(() => {
      void db.close();
    });
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
} catch (err) {
  fail(err);
}
