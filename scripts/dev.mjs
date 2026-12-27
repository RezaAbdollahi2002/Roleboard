// Development only. Runtime adapters are intentionally limited to loopback test data.
import './build.mjs';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
const { default: app } = await import('../dist/server/index.js');
const db = new DatabaseSync(':memory:');
db.exec(readFileSync('drizzle/0000_status.sql', 'utf8'));
db.exec(readFileSync('drizzle/0001_searches.sql', 'utf8'));
db.exec(readFileSync('drizzle/0002_result_pages.sql', 'utf8'));
const DB = {
  batch(statements) {
    db.exec('BEGIN');
    try {
      const results = statements.map((s) => s.run());
      db.exec('COMMIT');
      return results;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  },
  prepare(sql) {
    const st = db.prepare(sql);
    return {
      bind(...a) {
        return { all: () => ({ results: st.all(...a) }), run: () => st.run(...a) };
      },
    };
  },
};
const opts = process.argv.slice(2);
const opt = (k, alt) => (opts.includes(k) ? opts[opts.indexOf(k) + 1] : alt);
const port = Number(opt('--port', process.env.PORT || 5173));
createServer(async (req, res) => {
  try {
    const origin = 'http://' + req.headers.host;
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const headers = { ...req.headers, 'oai-authenticated-user-id': 'testing' };
    if (headers.origin) headers.origin = origin;
    const out = await app.fetch(
      new Request(new URL(req.url, origin), {
        method: req.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined,
      }),
      { DB },
    );
    res.writeHead(out.status, Object.fromEntries(out.headers));
    res.end(Buffer.from(await out.arrayBuffer()));
  } catch {
    res.writeHead(500);
    res.end('Preview error');
  }
}).listen(port, opt('--host', '127.0.0.1'), () => console.log('Roleboard listening on ' + port));
