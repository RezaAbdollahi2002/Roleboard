// Cloud runtime. Only opaque IDs, stages and integer scores are persistent.
const assets = /* STATIC_ASSETS */ {};
const vendors = {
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
      if (path === '/api/status') return await sync(req, env);
      if (req.method !== 'GET') return json({ error: 'Read only' }, 405);
      if (path === '/api/runtime')
        return json({ mode: 'web', sync: !!(env.DB && req.headers.get('oai-authenticated-user-id')) });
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
            "default-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'; connect-src 'self' https://openrouter.ai; media-src 'self' blob:; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; worker-src 'self' blob:",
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
