import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rank,
  skills,
  tailor,
  requirements,
  normalize,
  wanted,
  filterIssues,
  parsePosting,
  findPosting,
  pool,
  plain,
  keyOf,
  safeUrl,
  csvRead,
  exportCSV,
} from '../web/engine.js';
import { coach, topics, script, defaultRound, rounds } from '../web/interview.js';
import { samples, sampleProfile } from '../web/sample.js';
const role = {
  title: 'Data Scientist',
  company: 'Acme',
  description: 'Required\nPython, SQL\nPreferred\nKafka',
};
const profile = { resume: 'Applicant\n• Wrote Python scripts.', facts: 'SQL in a database course.' };

test('Repeated keywords never increase the denominator or the score', () => {
  const a = rank(role, profile),
    b = rank({ ...role, description: role.description + '\nKafka Kafka' }, profile);
  assert.deepEqual([a.before, a.score, a.draft], [40, 80, 80]);
  assert.equal(a.score, b.score);
  assert.equal(a.rows.length, 3);
});
test('Missing required evidence triggers review', () => {
  const r = rank({ ...role, description: 'Required\nPython SQL Kafka' }, profile);
  assert.equal(r.group, 'Review');
  assert.equal(r.score, 67);
  assert.equal(r.gaps[0].key, 'Kafka');
});
test('Unsupported terms in an edited draft get no points', () => {
  const r = rank({ ...role, draft: 'Kafka and SQL' }, profile);
  assert.equal(r.draft, 40);
  assert.equal(r.score, 80);
});
test('No knowledge is distinct from zero matching evidence', () => {
  assert.equal(rank(role, {}).score, null);
  assert.equal(rank({ description: 'good attitude' }, profile).score, null);
  assert.equal(rank(role, { resume: 'Other skills' }).score, 0);
});
test('Boundaries and aliases distinguish related names', () => {
  assert.deepEqual(skills('JavaScript'), ['JavaScript']);
  assert.ok(skills('K8s on Amazon Web Services').includes('AWS'));
  assert.ok(!skills('PostgreSQL').includes('SQL'));
  assert.equal(rank(role, { resume: 'I have never used Python.' }).score, 0);
});
test('Tailoring preserves unsupported gaps and original facts', () => {
  const out = tailor(role, profile);
  assert.match(out, /SQL in a database course/);
  assert.doesNotMatch(out, /Kafka/);
  assert.equal(profile.facts, 'SQL in a database course.');
});
test('Each sample score comes from the engine', () => {
  for (const j of samples()) {
    const r = rank(j, sampleProfile);
    assert.ok(r.score >= 0 && r.score <= 100);
    assert.equal(r.draft, rank({ ...j, draft: tailor(j, sampleProfile) }, sampleProfile).draft);
  }
});
test('Unknown compensation is flagged and confirmed conflicts are separate', () => {
  const p = { min: 85000, modes: ['Hybrid'] };
  assert.equal(filterIssues({}, p).check.length, 2);
  assert.equal(
    filterIssues({ min: 60000, max: 80000, currency: 'USD', mode: 'Remote' }, p).hard.length,
    2,
  );
  assert.equal(
    filterIssues({ min: 76000, max: 100000, currency: 'USD', mode: 'Hybrid' }, p).check.length,
    1,
  );
});
test('Only selected tracks and extra titles are matched', () => {
  const p = { tracks: ['Data Engineering'], keywords: 'analytics architect' };
  assert.ok(!wanted(role, p));
  assert.ok(wanted({ title: 'Data Engineer' }, p));
  assert.ok(wanted({ title: 'Analytics Architect' }, p));
});
test('Greenhouse imports a single posting and removes tracking IDs', () => {
  const p = parsePosting('https://boards.greenhouse.io/abc/jobs/1042?utm_source=mail');
  assert.equal(p.id, '1042');
  const r = findPosting(p, [
    {
      title: 'Developer',
      absolute_url: p.url,
      content: '&lt;p&gt;Python&lt;/p&gt;',
      location: { name: 'New York' },
    },
  ]);
  assert.equal(r.description, 'Python');
  assert.equal(r.location, 'New York');
  assert.equal(keyOf(r), keyOf({ url: 'https://job-boards.greenhouse.io/abc/jobs/1042?gh_src=ad' }));
});
test('Ashby application links match listing IDs', () => {
  const url = 'https://jobs.ashbyhq.com/abc/aa-bb';
  assert.equal(
    findPosting(parsePosting(url + '/application'), {
      jobs: [{ jobUrl: url, title: 'ML engineer', isRemote: true }],
    }).mode,
    'Remote',
  );
});
test('Lever uses plain public data and avoids guessing hourly pay', () => {
  const url = 'https://jobs.lever.co/abc/123';
  const [j] = normalize(
    'Lever',
    'abc',
    [
      {
        text: 'Engineer',
        hostedUrl: url,
        salaryRange: { interval: 'per-hour', min: 20, max: 40 },
        description: '<b>SQL</b>',
      },
    ],
    plain,
  );
  assert.equal(j.min, null);
  assert.equal(j.description, 'SQL');
  assert.equal(parsePosting(url + '/apply').id, '123');
});
test('Unsafe links, unsupported hosts and stale listings', () => {
  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('https://127.0.0.1/x'), '');
  assert.equal(parsePosting('https://example.com/jobs/7').source, undefined);
  assert.equal(findPosting(parsePosting('https://jobs.lever.co/a/3'), []), undefined);
});
test('CSV quoting and spreadsheet formula safety', () => {
  const csv = exportCSV([
    ['title', 'description'],
    ['=SUM(A3)', 'Line 1,\n"Line 2"'],
  ]);
  assert.deepEqual(csvRead(csv)[1], ["'=SUM(A3)", 'Line 1,\n"Line 2"']);
});
test('A failing provider leaves concurrent providers running', async () => {
  let active = 0,
    peak = 0;
  const out = await pool(
    [1, 2, 3, 4, 5].map((i) => async () => {
      peak = Math.max(peak, ++active);
      await new Promise((r) => setTimeout(r, 5));
      active--;
      if (i === 2) throw Error('unavailable');
      return i;
    }),
    3,
  );
  assert.equal(peak, 3);
  assert.equal(out[1].error, 'unavailable');
  assert.equal(out[4].value, 5);
});
test('Stage changes update interview plans, with role-specific study material', () => {
  assert.equal(defaultRound('saved'), 'intro');
  assert.equal(defaultRound('applied'), 'screen');
  assert.equal(defaultRound('technical'), 'technical');
  for (const t of Object.keys(topics)) {
    for (const step of Object.keys(rounds)) assert.equal(script(role, t, step, 'SQL').length, 3);
    assert.deepEqual(
      topics[t].links.map((x) => x[0]),
      ['Video', 'Text', 'Book'],
    );
  }
  assert.notEqual(
    coach('I used a sample.', 'technical', 0)[0],
    coach(
      'I would test the validation rules against the new data with a baseline comparison.',
      'technical',
      0,
    )[0],
  );
});
test('A plain Lever summary still includes the separately listed requirements', () => {
  const [j] = normalize(
    'Lever',
    'example',
    [
      {
        text: 'Software Engineer',
        hostedUrl: 'https://jobs.lever.co/example/123',
        descriptionPlain: 'Build tools',
        lists: [{ text: 'Required', content: '<li>SQL</li>' }],
      },
    ],
    plain,
  );
  assert.equal(requirements(j)[0].kind, 'required');
  assert.equal(requirements(j)[0].key, 'SQL');
});
