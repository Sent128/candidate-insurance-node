import { Writable } from 'node:stream';
import sql from 'mssql';
import { pino } from 'pino';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { testDbConfig } from './db-config.js';
import { expectProblem, TRACE_ID, useTestApp, VALIDATION } from './support.js';

const t = useTestApp({ swagger: true, corsOrigins: ['http://localhost:3000', 'https://app.example.com'] });

/** An app whose pool was never connected, so every query fails, logging into `lines`. */
function brokenApp(lines: Record<string, unknown>[] = []) {
  const sink = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
      done();
    },
  });
  return createApp({ db: new sql.ConnectionPool(testDbConfig()), clock: () => new Date(), logger: pino(sink) });
}

describe('GET /health', () => {
  it('says Healthy when SQL Server answers', async () => {
    const res = await t.api.get('/health').expect(200, 'Healthy');
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
  });

  it('says Unhealthy with 503 when SQL Server does not answer', async () => {
    const res = await request(brokenApp()).get('/health').expect(503, 'Unhealthy');
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
  });
});

describe('errors', () => {
  it('answers an unknown route with a 404 ProblemDetails', async () => {
    expectProblem(await t.api.get('/api/v1/nope?x=1'), 404, 'Route not found.');
    expectProblem(await t.api.patch('/api/v1/customers'), 404, 'Route not found.');
  });

  it('answers malformed JSON with a 400 on the body', async () => {
    const res = await t.api.post('/api/v1/customers').set('Content-Type', 'application/json').send('{"nationalId": ');
    expectProblem(res, 400, VALIDATION, { body: ['Request body must be valid JSON.'] });
  });

  it('answers a JSON body that is not an object with a 400 on the body', async () => {
    const res = await t.api.post('/api/v1/policies').send([1, 2]);
    expectProblem(res, 400, VALIDATION, { body: ['Request body must be a JSON object.'] });
  });

  it('hides an unexpected error behind a 500 and logs it under the same traceId', async () => {
    const lines: Record<string, unknown>[] = [];
    const res = await request(brokenApp(lines)).get('/api/v1/customers');

    expectProblem(res, 500, 'An unexpected error occurred.');
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.ts:\d+/);
    const logged = lines.find((line) => line.msg === 'Unhandled error');
    expect(logged).toMatchObject({ level: 50, req: { id: res.body.traceId, method: 'GET', path: '/api/v1/customers' } });
  });

  it('never logs the request body or query string', async () => {
    const lines: Record<string, unknown>[] = [];
    await request(brokenApp(lines)).post('/api/v1/customers?search=1103702071234').send({ nationalId: '1103702071234' });
    expect(lines.length).toBeGreaterThan(0);
    expect(JSON.stringify(lines)).not.toContain('1103702071234');
  });

  it('gives each request its own W3C trace id', async () => {
    const [a, b] = await Promise.all([t.api.get('/api/v1/customers/x'), t.api.get('/api/v1/customers/x')]);
    expect(a.body.traceId).toMatch(TRACE_ID);
    expect(a.body.traceId).not.toBe(b.body.traceId);
  });
});

describe('CORS', () => {
  it('allows the configured origins with any method and header', async () => {
    const res = await t.api.get('/api/v1/customers').set('Origin', 'https://app.example.com').expect(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://app.example.com');

    const preflight = await t.api
      .options('/api/v1/policies/x/cancel')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type,x-anything')
      .expect(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(preflight.headers['access-control-allow-methods']).toContain('DELETE');
    expect(preflight.headers['access-control-allow-headers']).toBe('content-type,x-anything');
  });

  it('sends no allow-origin header to other origins', async () => {
    const res = await t.api.get('/api/v1/customers').set('Origin', 'https://evil.example.com').expect(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('does not advertise Express', async () => {
    const res = await t.api.get('/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('Swagger', () => {
  it('serves the OpenAPI 3.1 document and the UI when enabled', async () => {
    const doc = await t.api.get('/swagger/v1/swagger.json').expect(200);
    expect(doc.body.openapi).toBe('3.1.0');
    expect(Object.keys(doc.body.paths)).toEqual([
      '/api/v1/customers',
      '/api/v1/customers/{id}',
      '/api/v1/policies',
      '/api/v1/policies/{id}',
      '/api/v1/policies/{id}/activate',
      '/api/v1/policies/{id}/cancel',
    ]);
    expect(doc.body.components.schemas.PolicyRequest.required).toEqual([
      'customerId',
      'productType',
      'startDate',
      'endDate',
      'sumInsured',
      'premium',
    ]);

    const ui = await t.api.get('/swagger/').expect(200);
    expect(ui.text).toContain('swagger-ui');
  });

  it('is not served when disabled', async () => {
    const app = createApp({ db: t.db, clock: () => new Date(), logger: pino({ level: 'silent' }) });
    expectProblem(await request(app).get('/swagger/v1/swagger.json'), 404, 'Route not found.');
  });
});
