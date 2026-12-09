#!/usr/bin/env node
// Usage:
//   node compare-apis.mjs record <baseUrl> <out.json>   run the scenario against a freshly seeded API
//   node compare-apis.mjs diff <a.json> <b.json> [labelA] [labelB]   print a Markdown diff of two recordings
import { readFileSync, writeFileSync } from 'node:fs';

const [mode, ...args] = process.argv.slice(2);
if (mode !== 'record' && mode !== 'diff') {
  console.error('usage: compare-apis.mjs record <baseUrl> <out.json> | diff <a.json> <b.json> [labelA] [labelB]');
  process.exit(2);
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TRACE = /^00-[0-9a-f]{32}-[0-9a-f]{16}-00$/;
const ORIGIN = 'http://localhost:3000';
const MISSING_ID = '6f1c2b8e-3d4a-4f5b-9c7d-0e1f2a3b4c5d';

function nationalId(base12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(base12[i]) * (13 - i);
  return base12 + ((11 - (sum % 11)) % 10);
}

function utcDaysFromNow(days) {
  const d = new Date();
  d.setUTCHours(3, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

const START = utcDaysFromNow(1);
const END_6M = utcDaysFromNow(180);
const END_2Y = utcDaysFromNow(730);
const END_20Y = utcDaysFromNow(365 * 20);

function policyBody(customerId, over = {}) {
  return { customerId, productType: 'Health', startDate: START, endDate: END_6M, sumInsured: 500000, premium: 12000, ...over };
}

function customerBody(over = {}) {
  return {
    nationalId: nationalId('310170023070'),
    firstName: 'Somchai',
    lastName: 'Jaidee',
    dateOfBirth: '1985-04-12',
    email: 'somchai@example.com',
    phone: '0812345678',
    ...over,
  };
}

async function seedCustomerId(ctx, call, n) {
  const res = await call('GET', `/api/v1/customers?search=customer${n}@example.com`);
  const id = res.body?.items?.[0]?.id;
  if (!id) throw new Error(`seed customer ${n} not found`);
  ctx.names.set(id.toLowerCase(), `<customer${n}>`);
  return id;
}

function remember(ctx, name, res) {
  const id = res.body?.id;
  if (id) ctx.names.set(id.toLowerCase(), `<${name}>`);
  ctx[name] = id;
}

const scenario = [
  ['customers: seed lookup', async (ctx, call) => {
    ctx.c1 = await seedCustomerId(ctx, call, 1);
    ctx.c2 = await seedCustomerId(ctx, call, 2);
    ctx.c3 = await seedCustomerId(ctx, call, 3);
    return call('GET', '/api/v1/customers');
  }],
  ['customers: page 2, pageSize 3', (ctx, call) => call('GET', '/api/v1/customers?page=2&pageSize=3')],
  ['customers: search "first1" is case-insensitive', (ctx, call) => call('GET', '/api/v1/customers?search=first1')],
  ['customers: search "%" is literal', (ctx, call) => call('GET', '/api/v1/customers?search=%25')],
  ['customers: page=0', (ctx, call) => call('GET', '/api/v1/customers?page=0')],
  ['customers: pageSize=0', (ctx, call) => call('GET', '/api/v1/customers?pageSize=0')],
  ['customers: pageSize=101', (ctx, call) => call('GET', '/api/v1/customers?pageSize=101')],
  ['customers: page=-1', (ctx, call) => call('GET', '/api/v1/customers?page=-1')],
  ['customers: page=abc', (ctx, call) => call('GET', '/api/v1/customers?page=abc')],
  ['customers: get by id', (ctx, call) => call('GET', `/api/v1/customers/${ctx.c1}`)],
  ['customers: get missing id', (ctx, call) => call('GET', `/api/v1/customers/${MISSING_ID}`)],
  ['customers: get non-guid id', (ctx, call) => call('GET', '/api/v1/customers/not-a-guid')],
  ['customers: create, bad checksum + bad email + future dob', (ctx, call) =>
    call('POST', '/api/v1/customers', customerBody({ nationalId: '1234567890123', email: 'nope', dateOfBirth: '2999-01-01' }))],
  ['customers: create, empty firstName', (ctx, call) => call('POST', '/api/v1/customers', customerBody({ firstName: '' }))],
  ['customers: create, duplicate national id of a seed', async (ctx, call) => {
    const seed = await call('GET', `/api/v1/customers/${ctx.c1}`);
    return call('POST', '/api/v1/customers', customerBody({ nationalId: seed.body.nationalId }));
  }],
  ['customers: create valid', async (ctx, call) => {
    const res = await call('POST', '/api/v1/customers', customerBody());
    remember(ctx, 'newCustomer', res);
    return res;
  }],
  ['customers: update seed 1', (ctx, call) =>
    call('PUT', `/api/v1/customers/${ctx.c1}`, customerBody({ nationalId: nationalId('100000000001'), email: 'customer1@example.com', firstName: 'Edited' }))],
  ['policies: list default', (ctx, call) => call('GET', '/api/v1/policies')],
  ['policies: filter status+productType, pageSize 5', (ctx, call) => call('GET', '/api/v1/policies?status=Draft&productType=Health&pageSize=5')],
  ['policies: filter customerId', (ctx, call) => call('GET', `/api/v1/policies?customerId=${ctx.c2}`)],
  ['policies: filter status=Bogus', (ctx, call) => call('GET', '/api/v1/policies?status=Bogus')],
  ['policies: search "0001"', (ctx, call) => call('GET', '/api/v1/policies?search=0001')],
  ['policies: create Health 6 months', async (ctx, call) => {
    const res = await call('POST', '/api/v1/policies', policyBody(ctx.c2));
    remember(ctx, 'p1', res);
    return res;
  }],
  ['policies: get created', (ctx, call) => call('GET', `/api/v1/policies/${ctx.p1}`)],
  ['policies: create, premium > sumInsured', (ctx, call) => call('POST', '/api/v1/policies', policyBody(ctx.c2, { premium: 600000 }))],
  ['policies: create, Health 2 years', (ctx, call) => call('POST', '/api/v1/policies', policyBody(ctx.c2, { endDate: END_2Y }))],
  ['policies: create, end before start', (ctx, call) => call('POST', '/api/v1/policies', policyBody(ctx.c2, { endDate: START, startDate: END_6M }))],
  ['policies: create Life 20 years', async (ctx, call) => {
    const res = await call('POST', '/api/v1/policies', policyBody(ctx.c3, { productType: 'Life', endDate: END_20Y }));
    remember(ctx, 'p2', res);
    return res;
  }],
  ['policies: create, unknown customer', (ctx, call) => call('POST', '/api/v1/policies', policyBody(MISSING_ID))],
  ['policies: create, productType Boat', (ctx, call) => call('POST', '/api/v1/policies', policyBody(ctx.c2, { productType: 'Boat' }))],
  ['policies: update draft', (ctx, call) => call('PUT', `/api/v1/policies/${ctx.p1}`, policyBody(ctx.c2, { premium: 15000, productType: 'Motor' }))],
  ['policies: activate draft', (ctx, call) => call('POST', `/api/v1/policies/${ctx.p1}/activate`)],
  ['customers: delete customer with active policy', (ctx, call) => call('DELETE', `/api/v1/customers/${ctx.c2}`)],
  ['policies: update active', (ctx, call) => call('PUT', `/api/v1/policies/${ctx.p1}`, policyBody(ctx.c2))],
  ['policies: delete active', (ctx, call) => call('DELETE', `/api/v1/policies/${ctx.p1}`)],
  ['policies: activate active', (ctx, call) => call('POST', `/api/v1/policies/${ctx.p1}/activate`)],
  ['policies: cancel, blank reason', (ctx, call) => call('POST', `/api/v1/policies/${ctx.p1}/cancel`, { reason: '  ' })],
  ['policies: cancel active', (ctx, call) => call('POST', `/api/v1/policies/${ctx.p1}/cancel`, { reason: 'Customer request' })],
  ['policies: cancel cancelled', (ctx, call) => call('POST', `/api/v1/policies/${ctx.p1}/cancel`, { reason: 'Again' })],
  ['policies: delete draft', (ctx, call) => call('DELETE', `/api/v1/policies/${ctx.p2}`)],
  ['policies: get deleted', (ctx, call) => call('GET', `/api/v1/policies/${ctx.p2}`)],
  ['policies: activate missing', (ctx, call) => call('POST', `/api/v1/policies/${MISSING_ID}/activate`)],
  ['customers: delete seed 3 (no active policy)', (ctx, call) => call('DELETE', `/api/v1/customers/${ctx.c3}`)],
  ['customers: get deleted seed 3', (ctx, call) => call('GET', `/api/v1/customers/${ctx.c3}`)],
  ['http: malformed JSON', (ctx, call) => call('POST', '/api/v1/policies', '{"customerId":', { raw: true })],
  ['http: unknown route', (ctx, call) => call('GET', '/api/v1/nope')],
  ['http: CORS preflight', (ctx, call) => call('OPTIONS', '/api/v1/customers', undefined, {
    headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'content-type' },
  })],
  ['http: health', (ctx, call) => call('GET', '/health')],
];

function makeCall(base) {
  return async (method, path, body, opts = {}) => {
    const headers = { Origin: ORIGIN, ...(opts.headers ?? {}) };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : opts.raw ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let parsed = text;
    try { parsed = text ? JSON.parse(text) : null; } catch { /* plain text body */ }
    return {
      status: res.status,
      contentType: res.headers.get('content-type')?.split(';')[0] ?? null,
      location: res.headers.get('location'),
      allowOrigin: res.headers.get('access-control-allow-origin'),
      body: parsed,
    };
  };
}

function normalize(ctx, value, key) {
  if (Array.isArray(value)) return value.map((v) => normalize(ctx, v));
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = normalize(ctx, value[k], k);
    if (Array.isArray(out.items)) {
      out.items = [...out.items].sort((a, b) =>
        String(a.nationalId ?? a.policyNumber ?? '').localeCompare(String(b.nationalId ?? b.policyNumber ?? '')));
    }
    return out;
  }
  if (typeof value !== 'string') return value;
  if (key === 'traceId') return TRACE.test(value) ? '<trace>' : `<non-w3c trace ${value}>`;
  if (key === 'createdAt' || key === 'updatedAt') return Number.isNaN(Date.parse(value)) ? value : '<timestamp>';
  if (GUID.test(value)) return ctx.names.get(value.toLowerCase()) ?? '<other-guid>';
  return value.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    (m) => ctx.names.get(m.toLowerCase()) ?? '<other-guid>');
}

async function run(base) {
  const ctx = { names: new Map() };
  const call = makeCall(base);
  const results = [];
  for (const [name, step] of scenario) {
    try {
      const res = await step(ctx, call);
      results.push({ name, res });
    } catch (err) {
      results.push({ name, res: { error: String(err) } });
    }
  }
  return results.map(({ name, res }) => ({ name, res: normalize(ctx, res) }));
}

if (mode === 'record') {
  const [base, out] = args;
  writeFileSync(out, JSON.stringify(await run(base), null, 2));
  console.log(`recorded ${scenario.length} steps from ${base} to ${out}`);
} else {
  const [fileA, fileB, labelA = 'A', labelB = 'B'] = args;
  const [a, b] = [JSON.parse(readFileSync(fileA, 'utf8')), JSON.parse(readFileSync(fileB, 'utf8'))];
  let same = 0;
  const lines = [`# ${labelA} vs ${labelB}`, '', `Scenario steps: ${a.length}`, ''];
  for (let i = 0; i < a.length; i++) {
    const ja = JSON.stringify(a[i].res, null, 2);
    const jb = JSON.stringify(b[i].res, null, 2);
    if (ja === jb) { same++; lines.push(`- same: ${a[i].name} (${a[i].res.status})`); continue; }
    lines.push(`- **differs: ${a[i].name}** (${a[i].res.status} vs ${b[i].res.status})`);
    lines.push('', '  <details><summary>responses</summary>', '');
    lines.push('```json', `// ${labelA}`, ja, `// ${labelB}`, jb, '```', '', '  </details>', '');
  }
  lines.splice(3, 0, `Identical after normalization: ${same}. Different: ${a.length - same}.`, '');
  console.log(lines.join('\n'));
}
