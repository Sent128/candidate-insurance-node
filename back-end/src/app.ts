import { randomBytes } from 'node:crypto';
import cors from 'cors';
import express, { type Express } from 'express';
import type sql from 'mssql';
import { pino, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import type { Clock } from './clock.js';
import { customersRouter } from './customers/routes.js';
import { openApiDocument } from './http/openapi.js';
import { problemHandler, unmatchedRoute } from './http/problem.js';
import { policiesRouter } from './policies/routes.js';

export interface AppOptions {
  db: sql.ConnectionPool;
  clock: Clock;
  logger?: Logger;
  corsOrigins?: readonly string[];
  swagger?: boolean;
}

/** A W3C traceparent value; it is the request id in every log line and in ProblemDetails.traceId. */
function newTraceId(): string {
  return `00-${randomBytes(16).toString('hex')}-${randomBytes(8).toString('hex')}-00`;
}

export function createApp({
  db,
  clock,
  logger = pino(),
  corsOrigins = ['http://localhost:3000'],
  swagger = false,
}: AppOptions): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      genReqId: newTraceId,
      // Only method and path: bodies and query strings can hold national IDs.
      serializers: {
        req: (req: { id: unknown; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
      },
    }),
  );
  app.use(cors({ origin: [...corsOrigins] }));
  app.use(express.json());

  app.get('/health', async (req, res) => {
    try {
      await db.request().query('SELECT 1');
      res.type('text/plain').send('Healthy');
    } catch (err) {
      req.log.warn({ err }, 'Health check failed');
      res.status(503).type('text/plain').send('Unhealthy');
    }
  });

  if (swagger) {
    const document = openApiDocument();
    app.get('/swagger/v1/swagger.json', (_req, res) => {
      res.json(document);
    });
    app.use(
      '/swagger',
      swaggerUi.serve,
      swaggerUi.setup(undefined, { swaggerOptions: { url: '/swagger/v1/swagger.json' } }),
    );
  }

  app.use('/api/v1/customers', customersRouter({ db, clock }));
  app.use('/api/v1/policies', policiesRouter({ db, clock }));
  app.use(unmatchedRoute);
  app.use(problemHandler);
  return app;
}
