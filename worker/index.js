// Opt-in cloud searches and status sync have separate storage and authorizations.
import {
  normalize,
  plain,
  wanted,
  filterIssues,
  tracks,
  levels,
  keyOf,
  nextRun,
  criteriaValid,
} from '../web/engine.js';
const assets = /* STATIC_ASSETS */ {};
const vendors = {
  Jobicy: () => 'https://jobicy.com/api/jobs?count=100&industry=engineering,data-science',
  Greenhouse: (b) => 'https://boards-api.greenhouse.io/v1/boards/' + b + '/jobs?content=true',
  Lever: (b) => 'https://api.lever.co/v0/postings/' + b + '?mode=json',
  Ashby: (b) => 'https://api.ashbyhq.com/posting-api/job-board/' + b + '?includeCompensation=true',
};
const feeds = new Map();
const json = (obj, code = 200) =>
  Response.json(obj, {
    status: code,
    headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
  });
const stat = /^[a-f0-9]{64}$/;
const stages = [
  'saved',
  'review',
  'prepared',
  'applied',
  'archived',
  'screen',
  'technical',
  'final',
  'offer',
  'closed',
];
async function fromBoard(url) {
  const name = url.searchParams.get('source'),
    board = url.searchParams.get('board') || '';
  if (!Object.hasOwn(vendors, name) || !/^[a-zA-Z0-9_-]{1,65}$/.test(board))
    return json({ error: 'Invalid job board.' }, 400);
  const id = url.searchParams.get('job');
  if (name === 'Jobicy' && (board !== 'remote' || id))
    return json({ error: 'Invalid Jobicy feed.' }, 400);
  if (id && !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return json({ error: 'Invalid job identifier.' }, 400);
  const single = id && name !== 'Ashby';
  const target = !single
    ? vendors[name](board)
    : name === 'Greenhouse'
      ? 'https://boards-api.greenhouse.io/v1/boards/' +
        board +
        '/jobs/' +
        id +
        '?pay_transparency=true&questions=true'
      : 'https://api.lever.co/v0/postings/' + board + '/' + id + '?mode=json';
  const cached = feeds.get(target);
  if (cached?.until > Date.now())
    return new Response(cached.text, {
      headers: { 'content-type': 'application/json', 'x-feed': 'cached' },
    });
  try {
    const r = await fetch(target, {
      redirect: 'error',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(9500),
    });
    if (!r.ok)
      return json(
        { error: 'Board returned HTTP ' + r.status + '. Check the board name or try later.' },
        502,
      );
    if (Number(r.headers.get('content-length')) > 10000000) throw Error('size');
    const reader = r.body.getReader(),
      decoder = new TextDecoder();
    let size = 0,
      body = '';
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 10000000) {
        await reader.cancel();
        throw Error('size');
      }
      body += decoder.decode(part.value, { stream: true });
    }
    body += decoder.decode();
    const data = JSON.parse(body);
    if (single && data.id != null) body = JSON.stringify([data]);
    else if (!Array.isArray(data.jobs || data)) throw Error('shape');
    if (size < 2000000) {
      if (feeds.size >= 6) feeds.delete(feeds.keys().next().value);
      feeds.set(target, { text: body, until: Date.now() + 180000 });
    }
    return new Response(body, {
      headers: {
        'content-type': 'application/json',
        'cache-control': 'private,max-age=120',
        'x-feed': 'fresh',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (e) {
    return json(
      {
        error:
          e.message === 'size'
            ? 'Feed exceeds 10 MB. Import the job instead.'
            : 'Unable to read the job board. Check its name or import the description.',
      },
      502,
    );
  }
}
async function sync(req, env) {
  const owner = req.headers.get('oai-authenticated-user-id');
  if (!owner || !env.DB) return json({ error: 'Private account required.' }, 401);
  if (req.method === 'GET') {
    const rows = await env.DB.prepare(
      'SELECT job,stage,score,updated FROM job_status WHERE owner=? ORDER BY updated DESC LIMIT 500',
    )
      .bind(owner)
      .all();
    return json(rows.results);
  }
  if (
    req.method !== 'PUT' ||
    req.headers.get('origin') !== new URL(req.url).origin ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return json({ error: 'Forbidden' }, 403);
  const body = await req.text();
  if (body.length > 512) return json({ error: 'Invalid size' }, 413);
  const data = JSON.parse(body);
  if (
    !data ||
    Object.keys(data).sort().join(',') !== 'job,score,stage' ||
    typeof data.job !== 'string' ||
    !stat.test(data.job) ||
    !stages.includes(data.stage) ||
    !(data.score === null || (Number.isInteger(data.score) && data.score >= 0 && data.score <= 100))
  )
    return json({ error: 'Only job ID, stage and score are allowed.' }, 400);
  const updated = Date.now();
  await env.DB.prepare(
    'INSERT INTO job_status (owner,job,stage,score,updated) VALUES (?,?,?,?,?) ON CONFLICT(owner,job) DO UPDATE SET stage=excluded.stage,score=excluded.score,updated=excluded.updated',
  )
    .bind(owner, data.job, data.stage, data.score, updated)
    .run();
  return json({ updated });
}
export default {
  async fetch(req, env) {
    try {
      const url = new URL(req.url),
        path = url.pathname === '/' ? '/index.html' : url.pathname;
      if (path === '/api/cloud')
        return cloud(req, env, url).catch(() =>
          json({ error: 'Could not process the schedule. Check the inputs and retry.' }, 400),
        );
      if (path === '/api/wake')
        return wake(req, env).catch(() => json({ error: 'Scheduler unavailable.' }, 503));
      if (path === '/api/status') return await sync(req, env);
      if (req.method !== 'GET') return json({ error: 'Read only' }, 405);
      if (path === '/api/runtime')
        return json({
          mode: 'web',
          scheduling: !!env.DB,
          sync: !!(env.DB && req.headers.get('oai-authenticated-user-id')),
        });
      if (path === '/api/board') return await fromBoard(url);
      if (!Object.hasOwn(assets, path)) return new Response('Not found', { status: 404 });
      const [mime, body] = assets[path];
      return new Response(body, {
        headers: {
          'content-type': mime,
          'referrer-policy': 'no-referrer',
          'permissions-policy': 'camera=(self), microphone=(self)',
          'x-content-type-options': 'nosniff',
          'cache-control': path.startsWith('/pdf.') ? 'private,max-age=86400' : 'no-cache',
          'content-security-policy':
            "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src 'self' https://openrouter.ai https://gmail.googleapis.com https://openlibrary.org https://hn.algolia.com; media-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:",
        },
      });
    } catch (e) {
      return json(
        { error: e instanceof SyntaxError ? 'Invalid JSON.' : 'Unable to complete request.' },
        e instanceof SyntaxError ? 400 : 500,
      );
    }
  },
};

// A device keeps a random schedule key. Only a one-way fingerprint is stored here.
// This identity is deliberately independent of job-status sync and model sessions.
async function ownerKey(req) {
  const key = req.headers.get('x-roleboard-device') || '';
  if (!/^[0-9a-f]{64}$/.test(key)) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function rows(db, statement, ...args) {
  return (
    await db
      .prepare(statement)
      .bind(...args)
      .all()
  ).results;
}
const publicSchedule = (row) => ({
  id: row.id,
  config: JSON.parse(row.config),
  due: row.due,
  enabled: !!row.enabled,
  running: row.lease > Date.now(),
  result: JSON.parse(row.result),
});
async function cloud(req, env, url) {
  const db = env.DB,
    owner = await ownerKey(req);
  if (!db) return json({ error: 'Cloud scheduling is available on the hosted website.' }, 503);
  if (!owner) return json({ error: 'Missing device key.' }, 401);
  if (req.method === 'GET') {
    if (url.searchParams.has('id')) {
      const q = url.searchParams;
      const [page] = await rows(
        db,
        'SELECT jobs FROM cloud_result_pages WHERE owner=? AND schedule=? AND run_at=? AND page=?',
        owner,
        q.get('id'),
        Number(q.get('at')),
        Number(q.get('page')),
      );
      if (!page) return json({ error: 'Results changed. Refresh your schedule and try again.' }, 404);
      return new Response(page.jobs, {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }
    const list = await rows(
      db,
      'SELECT * FROM cloud_searches WHERE owner=? ORDER BY updated DESC LIMIT 8',
      owner,
    );
    return json(list.map(publicSchedule));
  }
  if (
    !['POST', 'PUT', 'DELETE'].includes(req.method) ||
    req.headers.get('origin') !== url.origin ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return json({ error: 'Invalid origin.' }, 403);
  const input = await req.text();
  if (input.length > 6000) return json({ error: 'Reduce the number of filters.' }, 413);
  const body = JSON.parse(input);
  if (
    !/^[a-f0-9-]{36}$/.test(body.id) ||
    Object.keys(body).some((k) => !['id', 'config', 'enabled'].includes(k))
  )
    return json({ error: 'Invalid schedule.' }, 400);
  const now = Date.now(),
    id = body.id;
  if (req.method === 'DELETE') {
    await db.prepare('DELETE FROM cloud_searches WHERE owner=? AND id=?').bind(owner, id).run();
    return json({ deleted: true });
  }
  const [existing] = await rows(db, 'SELECT * FROM cloud_searches WHERE owner=? AND id=?', owner, id);
  if (req.method === 'POST') {
    if (!existing) return json({ error: 'Schedule not found.' }, 404);
    if (existing.lease > now) return json({ error: 'Already running.' }, 409);
    if (JSON.parse(existing.result).at > now - 60000)
      return json({ error: 'Please allow one minute between test runs.' }, 429);
    await runSearch(db, existing, true);
    return json({ ok: true });
  }
  if (typeof body.enabled !== 'boolean' || !criteriaValid(body.config))
    return json(
      { error: 'Check name, filters, day and time. Text filters have a 420-character limit.' },
      400,
    );
  if (
    !existing &&
    (await rows(db, 'SELECT id FROM cloud_searches WHERE owner=? LIMIT 8', owner)).length >= 8
  )
    return json({ error: 'This device already has eight schedules.' }, 409);
  const cfg = JSON.stringify(body.config),
    due = nextRun(body.config, now);
  const write = db
    .prepare(
      'INSERT INTO cloud_searches(owner,id,config,due,enabled,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(owner,id) DO UPDATE SET config=excluded.config,due=excluded.due,enabled=excluded.enabled,updated=excluded.updated,lease=0,result=CASE WHEN cloud_searches.config=excluded.config THEN cloud_searches.result ELSE ? END',
    )
    .bind(owner, id, cfg, due, Number(body.enabled), now, '{}');
  if (existing && existing.config !== cfg)
    await db.batch([
      write,
      db.prepare('DELETE FROM cloud_result_pages WHERE owner=? AND schedule=?').bind(owner, id),
    ]);
  else await write.run();
  return json({ due });
}
async function runSearch(db, row, manual = false) {
  const now = Date.now(),
    lease = now + 120000;
  const got = await db
    .prepare('UPDATE cloud_searches SET lease=? WHERE owner=? AND id=? AND updated=? AND lease<=?')
    .bind(lease, row.owner, row.id, row.updated, now)
    .run();
  if (got.meta?.changes === 0 || got.changes === 0) return false;
  const cfg = JSON.parse(row.config),
    p = cfg.prefs;
  const tasks = p.sources.flatMap((source) =>
    p.boards[source].split(', ').map((board) => ({ source, board })),
  );
  const excluded = p.exclude
    .toLowerCase()
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const results = new Map(),
    failures = [];
  let scanned = 0;
  async function work() {
    while (tasks.length) {
      const { source, board } = tasks.shift();
      try {
        const url = new URL('https://local.invalid/api/board');
        url.search = new URLSearchParams({ source, board });
        const r = await fromBoard(url);
        if (!r.ok) throw Error();
        const jobs = normalize(source, board, await r.json(), plain);
        scanned += jobs.length;
        for (const j of jobs) {
          if (!wanted(j, p) || excluded.some((k) => j.title.toLowerCase().includes(k))) continue;
          const flags = filterIssues(j, p);
          if (flags.hard.length) continue;
          const key = keyOf(j);
          results.set(key, {
            ...j,
            title: j.title.slice(0, 200),
            company: j.company.slice(0, 160),
            location: j.location.slice(0, 180),
            description: j.description,
            checks: flags.check,
          });
        }
      } catch {
        failures.push(source + ' · ' + board);
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, work));
  const jobs = [...results.values()].sort(
    (a, b) =>
      a.checks.length - b.checks.length ||
      (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0),
  );
  // Split by actual encoded byte length, preserving each complete normalized listing.
  // Readers request a specific run, so an update can never mix two result sets.
  const pages = [],
    encoder = new TextEncoder();
  let items = [],
    size = 2;
  for (const job of jobs) {
    const encoded = JSON.stringify(job),
      bytes = encoder.encode(encoded).length + 1;
    if (items.length && size + bytes > 420000) {
      pages.push('[' + items.join(',') + ']');
      items = [];
      size = 2;
    }
    items.push(encoded);
    size += bytes;
  }
  if (items.length) pages.push('[' + items.join(',') + ']');
  const result = JSON.stringify({
    at: now,
    manual,
    scanned,
    count: results.size,
    failures,
    pages: pages.length,
  });
  const due = manual && row.due > now ? row.due : nextRun(cfg, now);
  // Every statement depends on the lease. An edit or deletion cancels stale work.
  const locked = 'EXISTS(SELECT 1 FROM cloud_searches WHERE owner=? AND id=? AND lease=?)';
  const lock = [row.owner, row.id, lease];
  await db.batch([
    db
      .prepare('DELETE FROM cloud_result_pages WHERE owner=? AND schedule=? AND ' + locked)
      .bind(row.owner, row.id, ...lock),
    ...pages.map((page, i) =>
      db
        .prepare(
          'INSERT INTO cloud_result_pages(owner,schedule,run_at,page,jobs) SELECT ?,?,?,?,? WHERE ' +
            locked,
        )
        .bind(row.owner, row.id, now, i, page, ...lock),
    ),
    db
      .prepare(
        'UPDATE cloud_searches SET result=?,due=?,lease=0,updated=? WHERE owner=? AND id=? AND lease=?',
      )
      .bind(result, due, Date.now(), ...lock),
  ]);
  return true;
}
// The timer can wake due jobs but cannot read results, list schedules or write preferences.
const issuer = 'https://token.actions.githubusercontent.com';
const decodePart = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const jwtPart = (s) => JSON.parse(new TextDecoder().decode(decodePart(s)));
async function authorizedTimer(req) {
  const raw = req.headers.get('x-roleboard-timer') || '';
  if (!raw || raw.length > 12000) return false;
  try {
    const [h, p, s, extra] = raw.split('.');
    const hdr = jwtPart(h),
      claims = jwtPart(p);
    const repo = 'RezaAbdollahi2002/Roleboard';
    const now = Date.now() / 1000;
    if (
      extra !== undefined ||
      hdr.alg !== 'RS256' ||
      !hdr.kid ||
      claims.iss !== issuer ||
      claims.aud !== new URL(req.url).origin ||
      claims.repository !== repo ||
      claims.ref !== 'refs/heads/main' ||
      claims.workflow_ref !== repo + '/.github/workflows/search.yml@refs/heads/main' ||
      !['schedule', 'workflow_dispatch', 'push'].includes(claims.event_name) ||
      !Number.isFinite(claims.exp) ||
      claims.exp < now ||
      !(claims.nbf <= now + 30) ||
      !(claims.iat > now - 600)
    )
      return false;
    const response = await fetch(issuer + '/.well-known/jwks', {
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
    const jwk = (await response.json()).keys.find((k) => k.kid === hdr.kid && k.kty === 'RSA');
    if (!jwk) return false;
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk, alg, false, ['verify']);
    return await crypto.subtle.verify(alg, key, decodePart(s), new TextEncoder().encode(h + '.' + p));
  } catch {
    return false;
  }
}
async function wake(req, env) {
  if (req.method !== 'POST' || !(await authorizedTimer(req)))
    return json({ error: 'Scheduler identity required.' }, 403);
  if (!env.DB) return json({ error: 'No database.' }, 503);
  const now = Date.now();
  const due = await rows(
    env.DB,
    'SELECT * FROM cloud_searches WHERE enabled=1 AND due<=? AND lease<=? ORDER BY due LIMIT 12',
    now,
    now,
  );
  let budget = 44;
  for (const row of due) {
    const n = Object.values(JSON.parse(row.config).prefs.boards).reduce(
      (a, b) => a + b.split(', ').length,
      0,
    );
    if (n > budget) return json({ more: true });
    budget -= n;
    await runSearch(env.DB, row);
  }
  return json({ more: due.length === 12 });
}
