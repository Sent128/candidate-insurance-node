import { setTimeout as sleep } from 'node:timers/promises';
import { migrate } from '../../src/db/schema.js';
import { testDbConfig } from './db-config.js';

const SQL_SERVER_STARTUP_MS = 120_000;

export default async function setup() {
  const deadline = Date.now() + SQL_SERVER_STARTUP_MS;
  for (;;) {
    try {
      await migrate(testDbConfig());
      return;
    } catch (err) {
      if (Date.now() > deadline) throw err;
      await sleep(2_000);
    }
  }
}
