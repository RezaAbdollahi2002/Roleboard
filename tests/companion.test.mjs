import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { destination, fillContacts, runBatch } from '../companion/agent.js';

const first = 'https://job-boards.greenhouse.io/example/jobs/123';
const second = 'https://jobs.lever.co/example/ff721098-7123-42d1-ae5c-e90471bc8fb1/apply';
const manifest = JSON.parse(readFileSync('companion/manifest.json'));
test('Companion accepts only specific hosted job paths, with optional access', () => {
  assert.deepEqual(manifest.permissions, ['activeTab', 'scripting']);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(destination(first + '?gh_src=test'), first);
  assert.equal(destination(second.replace('/apply', '')), second);
  for (const u of [
    'https://example.com/apply',
    first + '/submit',
    first.replace('.io/', '.io.evil/'),
    first.replace('https:', 'http:'),
    first.replace('https://', 'https://someone@'),
  ])
    assert.equal(destination(u), null);
});
test('Approved jobs run concurrently and isolate failures', async () => {
  let running = 0,
    peak = 0;
  const result = await runBatch([{ url: first }, { url: second }], async (_, i) => {
    peak = Math.max(++running, peak);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    if (i === 0) throw Error('Redirect');
  });
  assert.equal(peak, 2);
  assert.deepEqual(
    result.map((t) => t.status),
    ['rejected', 'fulfilled'],
  );
  await assert.rejects(runBatch(Array(5).fill({ url: first }), () => {}));
  await assert.rejects(runBatch([{ url: first }, { url: first }], () => {}));
  await assert.rejects(runBatch([{ url: null }], () => {}));
});
function fixtures(t, fields, options = {}) {
  class FakeInput {
    constructor([name, label, props]) {
      Object.assign(
        this,
        {
          name,
          labels: [{ innerText: label }],
          value: '',
          type: 'text',
          isConnected: true,
          maxLength: -1,
          events: [],
        },
        props,
      );
    }
    get value() {
      return this._value;
    }
    set value(x) {
      this._value = x;
    }
    checkVisibility() {
      return !this.hidden;
    }
    getClientRects() {
      return [1];
    }
    getAttribute() {
      return null;
    }
    closest() {
      return null;
    }
    dispatchEvent(e) {
      this.events.push(e.type);
    }
  }
  const inputs = fields.map((x) => new FakeInput(x));
  globalThis.location = new URL(options.url || first);
  globalThis.HTMLInputElement = FakeInput;
  globalThis.document = { querySelectorAll: () => inputs, querySelector: () => options.challenge };
  t.after(() => {
    delete globalThis.location;
    delete globalThis.HTMLInputElement;
    delete globalThis.document;
  });
  return inputs;
}
test('Fills only confirmed fields with both unique names and visible labels', (t) => {
  const form = fixtures(t, [
    ['first_name', 'First Name*'],
    ['last_name', 'Last Name', { value: 'Existing' }],
    ['email', 'Email', { type: 'email' }],
    ['phone', 'Phone', { hidden: true }],
    ['ssn', 'Email'],
    ['name', 'Preferred pronouns'],
    ['apply', 'Submit', { type: 'submit' }],
    ['consent', 'I agree', { type: 'checkbox' }],
    ['resume', 'Résumé', { type: 'file' }],
  ]);
  const result = fillContacts(first, {
    first: 'Alex',
    last: 'New',
    email: 'alex@example.org',
    phone: '555',
    full: 'Alex New',
  });
  assert.deepEqual(result.filled, ['first', 'email']);
  assert.deepEqual(
    form.map((n) => n.value),
    ['Alex', 'Existing', 'alex@example.org', '', '', '', '', '', ''],
  );
  assert.deepEqual(
    form.flatMap((n) => n.events),
    ['input', 'input'],
  );
});
test('An ambiguous contact or changed destination stops field entry', (t) => {
  const form = fixtures(t, [
    ['email', 'Email'],
    ['email', 'Email'],
  ]);
  assert.deepEqual(fillContacts(first, { email: 'a@example.org' }).filled, []);
  assert.deepEqual(fillContacts(second, { email: 'a@example.org' }).filled, []);
  assert.deepEqual(
    form.flatMap((n) => n.events),
    [],
  );
});
test('A sign-in challenge stops all writes', (t) => {
  const form = fixtures(t, [['email', 'Email']], { challenge: true });
  assert.deepEqual(fillContacts(first, { email: 'a@example.org' }).filled, []);
  assert.equal(form[0].value, '');
});
