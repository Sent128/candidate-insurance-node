import { pino } from 'pino';
import { loadConfig } from '../config.js';
import { migrate } from './schema.js';

const logger = pino();
try {
  const { db } = loadConfig();
  await migrate(db);
  logger.info({ database: db.database }, 'Schema is up to date');
} catch (err) {
  logger.fatal({ err }, 'Migration failed');
  process.exit(1);
}
