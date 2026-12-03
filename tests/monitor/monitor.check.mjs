import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { URL } from 'node:url';
import { readFileSync } from 'node:fs';
import express from 'express';
import knex from 'knex';
import { createMonitorRouter } from '../../src/routes/monitorRouter.js';
import { createMonitorController } from '../../src/controllers/monitorController.js';
import { createMonitorService, monitorDay } from '../../src/services/monitorService.js';
import { createMonitorRepository } from '../../src/repositories/monitorRepository.js';

const token = 'ab'.repeat(32); // Synthetic fixture, never used outside this test.
const hash = createHash('sha256').update(token).digest('hex');
const now = new Date('2026-12-03T01:00:00.000Z'); // 22h on December 2 in Brasilia.
const marm = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url))).name === 'saas-marmitaria-backend';

async function fixture(t, { getHash = () => hash, limit = 120, repo = {} } = {}) {
  const calls = [];
  const repository = {
    catalog: async (args) => { calls.push(['catalog', args]); return [{ id: '1', nome: 'Item', imagem_url: null }]; },
    logins: async (args) => { calls.push(['logins', args]); return { total: '3', last_login_at: '2026-12-02T20:00:00Z' }; },
    ...repo,
  };
  const app = express();
  app.use('/monitor', createMonitorRouter(createMonitorController(createMonitorService(repository, () => now)), { getHash, limit }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }));
  return {
    calls,
    request: (path, opts = {}) => globalThis.fetch(`http://127.0.0.1:${server.address().port}/monitor${path}`, {
      ...opts, headers: opts.headers ?? { Authorization: `Bearer ${token}` },
    }),
  };
}

test('requires dedicated bearer token; cookies, URL tokens, hash and malformed credentials fail before DB', async (t) => {
  const f = await fixture(t);
  for (const headers of [{}, { Cookie: `token=${token}` }, { Authorization: `Bearer ${hash}` }, { Authorization: 'Bearer short' }, { Authorization: `Bearer ${'cd'.repeat(32)}` }]) {
    const res = await f.request('/catalogo', { headers });
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  }
  assert.equal((await f.request(`/catalogo?token=${token}`, { headers: {} })).status, 401);
  assert.deepEqual(f.calls, []);
  assert.equal((await f.request('/catalogo')).status, 200);
});

test('missing or malformed configuration disables only the monitor without reading DB', async (t) => {
  for (const value of [undefined, '', 'xyz', 'aa']) {
    const f = await fixture(t, { getHash: () => value });
    assert.equal((await f.request('/logins')).status, 503);
    assert.equal(f.calls.length, 0);
  }
});

test('router has no write endpoints and limits excessive calls', async (t) => {
  const f = await fixture(t, { limit: 2 });
  assert.equal((await f.request('/catalogo', { method: 'POST' })).status, 404);
  assert.equal((await f.request('/logins')).status, 200);
  const denied = await f.request('/logins');
  assert.equal(denied.status, 429);
  assert.equal(denied.headers.get('cache-control'), 'no-store');
  assert.equal(f.calls.length, 1);
});

test('keyset pagination preserves bigint IDs and excludes sentinel row', async (t) => {
  const f = await fixture(t, { repo: { catalog: async (q) => {
    assert.deepEqual(q, { after: '9007199254740993', limit: 3 });
    return [{ id: '9007199254740994' }, { id: '9007199254740995' }, { id: '9007199254740996' }];
  } } });
  const res = await f.request('/catalogo?after=9007199254740993&limit=2');
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).data, { items: [{ id: '9007199254740994' }, { id: '9007199254740995' }], next_after: '9007199254740995' });
  const empty = createMonitorService({ catalog: async () => [] });
  assert.deepEqual(await empty.catalog({}), { items: [], next_after: null });
});

test('rejects invalid/duplicated/injected pagination and unknown parameters before DB', async (t) => {
  const f = await fixture(t);
  for (const query of ['limit=201', 'limit=-1', 'limit=0', 'limit=1&limit=2', 'after=-1', 'after=1e3', 'after=9223372036854775808', 'after=1%27%20OR%201=1', 'password=unused']) {
    assert.equal((await f.request(`/catalogo?${query}`)).status, 400, query);
  }
  assert.deepEqual(f.calls, []);
});

test('22h report uses Brasilia day, aggregates only and marks snapshot instant', async (t) => {
  assert.equal(monitorDay(new Date('2026-12-03T02:59:59Z')), '2026-12-02');
  assert.equal(monitorDay(new Date('2026-12-03T03:00:00Z')), '2026-12-03');
  const f = await fixture(t);
  const res = await f.request('/logins');
  assert.deepEqual((await res.json()).data, {
    date: '2026-12-02', timezone: 'America/Sao_Paulo', as_of: now.toISOString(),
    successful_logins: 3, last_login_at: '2026-12-02T20:00:00Z',
  });
  assert.deepEqual(f.calls, [['logins', { day: '2026-12-02', asOf: now.toISOString() }]]);
});

test('invalid/future dates fail; valid leap day and empty result work', async (t) => {
  const f = await fixture(t, { repo: { logins: async () => ({ total: '0', last_login_at: null }) } });
  for (const query of ['date=2026-02-29', 'date=2026-02-30', 'date=2026-13-01', 'date=2026-12-03', 'date=2026-12-02&date=2026-12-01', 'date=2026-1-2']) {
    assert.equal((await f.request(`/logins?${query}`)).status, 400, query);
  }
  const res = await f.request('/logins?date=2024-02-29');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data.successful_logins, 0);
});

test('DB outage is unavailable, never zero or raw database error', async (t) => {
  const fail = async () => { throw new Error('SECRET_DATABASE_CONNECTION_STRING'); };
  const f = await fixture(t, { repo: { logins: fail, catalog: fail } });
  for (const path of ['/logins', '/catalogo']) {
    const res = await f.request(path);
    assert.equal(res.status, 503);
    assert.deepEqual(await res.json(), { status: 'fail', code: 'MONITOR_UNAVAILABLE' });
  }
});

test('repository emits bounded read-only SQL and exact successful-login action', async () => {
  const db = knex({ client: 'pg' });
  const queries = [];
  db.client.runner = (builder) => ({ run: async () => {
    const q = builder.toSQL(); queries.push(q);
    if (q.sql.includes('from "logs"')) return { total: '1', last_login_at: null };
    return [{ id: '9007199254740993', nome: '  Feijão & arroz  ', disponivel_hoje: false, ativo: false, imagem_url: null }];
  } });
  try {
    const repository = createMonitorRepository(() => db);
    const items = await repository.catalog({ after: '0', limit: 101 });
    assert.equal(items[0].id, '9007199254740993');
    if (marm) assert.equal(items[0].image_path, '/alimentos/Feij%C3%A3o%20%26%20arroz.webp');
    else assert.equal(items[0].imagem_url, null);
    await repository.logins({ day: '2026-12-02', asOf: now.toISOString() });
    const [catalog, logs] = queries;
    assert.match(catalog.sql, /"deletado_em" is null/);
    assert.match(catalog.sql, /"id" > \?/);
    assert.match(catalog.sql, /order by "id" asc limit \?/);
    assert.deepEqual(catalog.bindings, ['0', 101]);
    assert.ok(!catalog.sql.includes('"ativo" ='));
    assert.ok(!catalog.sql.includes('"disponivel_hoje" ='));
    assert.match(logs.sql, /where "acao" = \?/);
    assert.ok(!logs.sql.includes('like'));
    assert.equal(logs.bindings[0], marm ? 'USUARIOS.LOGIN' : 'AUTH.LOGIN');
    assert.match(logs.sql, /"criado_em" >=/);
    assert.match(logs.sql, /"criado_em" </);
    assert.match(logs.sql, /"criado_em" <=/);
    assert.match(logs.sql, /America\/Sao_Paulo/);
    assert.deepEqual(logs.bindings.slice(1, 4), ['2026-12-02', '2026-12-02', now.toISOString()]);
    assert.ok(!/payload|email|usuario_id|descricao/.test(logs.sql));
    assert.ok(queries.every((q) => q.sql.startsWith('select ') && q.timeout === 5000));
  } finally { await db.destroy(); }
});
