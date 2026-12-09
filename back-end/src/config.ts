import { z } from 'zod';
import { parseConnectionString } from './db/pool.js';

const envSchema = z.object({
  NODE_ENV: z.string().default('production'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  DB_CONNECTION_STRING: z.string().min(1).transform(parseConnectionString),
  CORS_ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((origins) =>
      origins
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin !== ''),
    ),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(env);
  if (!result.success) throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  const { NODE_ENV, PORT, DB_CONNECTION_STRING, CORS_ALLOWED_ORIGINS } = result.data;
  return {
    isDevelopment: NODE_ENV === 'development',
    port: PORT,
    db: DB_CONNECTION_STRING,
    corsOrigins: CORS_ALLOWED_ORIGINS,
  };
}
