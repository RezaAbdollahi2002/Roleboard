import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../worker/index.js';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const base = 'https://roleboard.example';
function fixture() {
  const database = new DatabaseSync(':memory:');
  database.exec(readFileSync('drizzle/0000_status.sql', 'utf8'));
  const DB = {
    prepare(sql) {
      const st = database.prepare(sql);
      return {
        bind(...p) {
          return { run: () => st.run(...p), all: () => ({ results: st.all(...p) }) };
        },
      };
    },
  };
  return (path, body, user = 'alex', origin = base) =>
    app.fetch(
      new Request(base + path, {
        method: body ? 'PUT' : 'GET',
        headers: { 'Content-Type': 'application/json', origin, 'oai-authenticated-user-id': user },
        body: body ? JSON.stringify(body) : undefined,
      }),
      { DB },
    );
}
const progress = { job: 'a'.repeat(64), score: 76, stage: 'technical' };
test('Status records are private to an authenticated owner', async () => {
  const call = fixture();
  assert.equal((await call('/api/status', progress)).status, 200);
  assert.deepEqual(await (await call('/api/status', null, 'bob')).json(), []);
  assert.equal((await call('/api/status', null, '')).status, 401);
  assert.equal((await (await call('/api/status')).json())[0].score, 76);
});
test('No cloud path for documents or extra fields', async () => {
  const call = fixture();
  for (const data of [
    { resume: 'private' },
    { answer: 'hello' },
    { score: 103 },
    { stage: 'submit' },
    { job: 'plain URL' },
  ])
    assert.equal((await call('/api/status', { ...progress, ...data })).status, 400);
  assert.equal((await call('/api/status', progress, 'alex', 'https://other.example')).status, 403);
  assert.equal((await call('/api/submit', progress)).status, 405);
});
test('Only named providers and safe identifiers reach the network', async () => {
  const call = fixture();
  for (const path of [
    '?source=test&board=valid',
    '?source=Lever&board=..',
    '?source=Greenhouse&board=a&job=../../evil',
    '?source=__proto__&board=test',
  ])
    assert.equal((await call('/api/board' + path)).status, 400);
});
test('Feed errors are explicit and request methods are read only', async (t) => {
  const call = fixture();
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.match(url, /^https:\/\/api\.lever\.co/);
    assert.equal(init.redirect, 'error');
    assert.equal(init.method ?? 'GET', 'GET');
    return Response.json({ message: 'missing' }, { status: 404 });
  });
  assert.equal((await call('/api/board?source=Lever&board=abc')).status, 502);
  assert.equal(mock.mock.calls.length, 1);
});
test('Short-lived cache prevents repeated public reads', async (t) => {
  const call = fixture();
  const mock = t.mock.method(globalThis, 'fetch', async () => Response.json({ jobs: [] }));
  for (let i = 0; i < 2; i++)
    assert.equal((await call('/api/board?source=Ashby&board=example')).status, 200);
  assert.equal(mock.mock.calls.length, 1);
});
