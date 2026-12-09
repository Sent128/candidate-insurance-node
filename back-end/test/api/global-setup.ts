import { migrate } from '../../src/db/schema.js';
import { testDbConfig } from './db-config.js';

export default async function setup() {
  await migrate(testDbConfig());
}
