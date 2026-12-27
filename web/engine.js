// A deterministic, inspectable baseline. Unmentioned skills have no evidence.
export const tracks = {
  'AI & Data Analytics':
    /\b(data analyst|ai analyst|analytics|business intelligence|bi analyst|artificial intelligence|applied ai|ai engineer|ai software|generative ai|insights analyst)\b/i,
  'Machine Learning':
    /\b(machine learning|ml|mlops|deep learning|nlp|computer vision|research engineer|llm|applied scientist)\b/i,
  'Software Engineering':
    /\b(software|full.?stack|backend|back.end|front.end|frontend|ios|android|web developer|application developer|platform engineer|swe)\b/i,
  'Data Science':
    /\b(data scien\w+|decision scien\w+|research scientist|applied scientist|quantitative)\b/i,
  'Data Engineering':
    /\b(data engineer\w*|data platform|analytics engineer\w*|data infrastructure|etl developer|data warehouse|big data)\b/i,
};
const terms =
  'Python|SQL|Java|JavaScript|TypeScript|C++|C#|Scala|Kotlin|Rust|Golang|Swift|Dart|Flutter|React|Vue|Angular|Node.js|FastAPI|Django|Flask|Spring Boot|REST|GraphQL|gRPC|Git|Linux|Docker|Kubernetes|Terraform|CI/CD|AWS|Azure|GCP|Lambda|DynamoDB|S3|EC2|PostgreSQL|MySQL|Redis|MongoDB|Kafka|Flink|Spark|Snowflake|Databricks|Airflow|dbt|BigQuery|Hadoop|ETL|Tableau|Power BI|Qlik|Excel|SAS|pandas|NumPy|scikit-learn|PyTorch|TensorFlow|Keras|Hugging Face|LangChain|RAG|LLMs|NLP|Computer vision|Machine learning|Deep learning|MLOps|Feature engineering|Data modeling|Data quality|Data visualization|Statistics|Regression|Forecasting|A/B testing|Experimentation|Unit testing|Microservices|Distributed systems|Dashboards|Algorithms|Data structures|Communication|Presentation|Agile|Testing|Jupyter|Model evaluation|Production deployment|Transformers|Data pipelines|Linux|Looker|Elasticsearch|Next.js|Figma|Graph databases|Prompt engineering'.split(
    '|',
  );
const aliases = {
  AWS: ['Amazon Web Services'],
  GCP: ['Google Cloud Platform', 'Google Cloud'],
  Kubernetes: ['K8s'],
  PostgreSQL: ['Postgres'],
  REST: ['RESTful', 'REST APIs'],
  PyTorch: ['torch'],
  Spark: ['Apache Spark', 'PySpark'],
  LLMs: ['LLM', 'large language models', 'large language model'],
  NLP: ['natural language processing'],
  'scikit-learn': ['sklearn'],
  'Machine learning': ['ML'],
  Dashboards: ['dashboard'],
  Presentation: ['presentations'],
  'Data pipelines': ['data pipeline'],
  'Node.js': ['NodeJS'],
  'Power BI': ['PowerBI'],
  TypeScript: ['Typescript'],
};
export const escRE = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patterns = new Map();
function expression(key) {
  if (!patterns.has(key))
    patterns.set(
      key,
      new RegExp(
        '(?:^|[^a-z0-9_])(?:' +
          [key, ...(aliases[key] || [])].map(escRE).join('|') +
          ')(?=$|[^a-z0-9_])',
        'i',
      ),
    );
  return patterns.get(key);
}
export function skills(text) {
  return [...new Set(terms)].filter((key) => expression(key).test(text));
}
export function requirements(job) {
  if (job.req) return job.req;
  const result = new Map();
  const shortlist = skills(job.description || '');
  let section = 'mentioned';
  for (const line of (job.description || '')
    .slice(0, 45000)
    .split(/\n+|(?<=[.!?])\s+/)
    .slice(0, 250)) {
    if (
      /^(?:preferred|nice to have|bonus|desirable|optional|extra credit|it.s a plus)/i.test(line.trim())
    )
      section = 'preferred';
    else if (
      /^(?:required|requirements|must have|minimum|basic qualifications|what you.ll need|essential)/i.test(
        line.trim(),
      )
    )
      section = 'required';
    else if (
      /^(?:responsibilities|benefits|about us|what you.ll do|our team|compensation)/i.test(line.trim())
    )
      section = 'mentioned';
    const kind = /preferred|nice.to.have|bonus|optional|a plus|not required/i.test(line)
      ? 'preferred'
      : /\b(?:must have|is required|are required|you need)\b/i.test(line)
        ? 'required'
        : section;
    for (const key of shortlist) {
      if (!expression(key).test(line)) continue;
      const old = result.get(key);
      if (!old || (old.kind !== 'required' && kind === 'required'))
        result.set(key, { key, kind, quote: line.trim().slice(0, 400) });
    }
  }
  return [...result.values()];
}
export function evidence(text, key) {
  const exp = expression(key);
  return (
    text
      .split(/\n+|(?<=[.!?])\s+/)
      .find(
        (line) =>
          exp.test(line) &&
          !/\b(no experience|never|not familiar|lack of|unfamiliar|haven't|have not|learning goals|wish list|no knowledge|no practical|without|not used|not proficient)\b/i.test(
            line,
          ) &&
          !new RegExp('\\bno\\s+' + escRE(key) + '\\b', 'i').test(line),
      )
      ?.trim() || ''
  );
}
export function rank(job, profile) {
  const req = requirements(job);
  const rows = req.map((r) => {
    const before = evidence(profile.resume || '', r.key);
    const supplemental = evidence(profile.facts || '', r.key);
    const after = job.draft != null ? evidence(job.draft, r.key) : before || supplemental;
    return {
      ...r,
      weight: r.kind === 'required' ? 2 : 1,
      before,
      supplemental,
      after,
      hit: before || supplemental,
    };
  });
  const total = rows.reduce((n, r) => n + r.weight, 0);
  const pct = (predicate) =>
    total && profile.resume?.trim()
      ? Math.round((100 * rows.reduce((n, r) => n + (predicate(r) ? r.weight : 0), 0)) / total)
      : null;
  const score = pct((r) => r.hit),
    before = pct((r) => r.before),
    draft = pct((r) => r.hit && r.after);
  const gaps = rows.filter((r) => !r.hit),
    block = gaps.some((r) => r.kind === 'required');
  const group =
    score === null
      ? 'Unscored'
      : score < 55
        ? 'Stretch'
        : block
          ? 'Review'
          : score >= 80
            ? 'Strong'
            : 'Possible';
  return { rows, score, before, draft, gaps, group, block };
}
// Keep the original chronology and facts. Move relevant bullets only within contiguous lists.
export function tailor(job, profile) {
  const r = rank({ ...job, draft: null }, profile);
  const strength = (line) =>
    r.rows.reduce((n, e) => n + (expression(e.key).test(line) ? e.weight : 0), 0);
  const lines = profile.resume.trim().split('\n');
  const output = [];
  let run = [];
  const flush = () => {
    output.push(...run.sort((a, b) => strength(b) - strength(a)));
    run = [];
  };
  for (const line of lines) {
    if (/^\s*[-•*▪●]\s*/.test(line)) run.push(line);
    else {
      flush();
      output.push(line);
    }
  }
  flush();
  const extras = [
    ...new Set(r.rows.filter((v) => !v.before && v.supplemental).map((v) => v.supplemental)),
  ];
  const matches = r.rows
    .filter((v) => v.hit && skills(v.hit).includes(v.key))
    .sort((a, b) => b.weight - a.weight)
    .map((v) => v.key);
  const focus = matches.length ? ['Relevant skills', matches.slice(0, 10).join(' · ')] : [];
  if (focus.length) output.splice(Math.min(1, output.length), 0, '', ...focus, '');
  if (extras.length)
    output.push('', 'Additional experience', ...extras.map((f) => '• ' + f.replace(/^[•*-]\s*/, '')));
  return output.join('\n').trim();
}
export function safeUrl(text) {
  try {
    const u = new URL(text);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      !u.hostname.includes('.') ||
      u.hostname.endsWith('.local') ||
      /^[\d.]+$/.test(u.hostname)
    )
      return '';
    for (const key of [...u.searchParams.keys()])
      if (/^(utm_|tracking|trk|refid|gh_src|source$|li_fat_id)/i.test(key)) u.searchParams.delete(key);
    u.hash = '';
    return u.toString();
  } catch {
    return '';
  }
}
export function keyOf(job) {
  const link = safeUrl(job.url);
  const shared = parsePosting(link);
  if (shared?.id) return [shared.source, shared.board, shared.id].join(':');
  return (
    link || [job.company, job.title, job.location].join('|').toLowerCase().replace(/\s+/g, ' ').trim()
  );
}
export function duplicate(existing, job) {
  const id = keyOf(job);
  return existing.find((j) => keyOf(j) === id);
}
export function filterIssues(j, p) {
  const hard = [],
    check = [];
  if (p.min) {
    if (j.max == null || !j.min || j.currency !== 'USD') check.push('Confirm annual USD salary');
    else if (j.max < p.min) hard.push('Below salary floor');
    else if (j.min < p.min) check.push('Range overlaps salary floor');
  }
  if (p.modes?.length) {
    if (!j.mode || j.mode === 'Unlisted') check.push('Confirm work arrangement');
    else if (!p.modes.includes(j.mode)) hard.push('Work arrangement');
  }
  const locations = (p.location || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (locations.length) {
    if (!j.location || j.location === 'Unlisted' || j.mode === 'Remote')
      check.push('Confirm location eligibility');
    else if (!locations.some((s) => j.location.toLowerCase().includes(s)))
      check.push('Location differs');
  }
  return { hard, check };
}
export function wanted(j, p) {
  const keywords = (p.keywords || '')
    .split(',')
    .map((s) => s.toLowerCase().trim())
    .filter(Boolean);
  return (
    !(p.tracks.length + keywords.length) ||
    p.tracks.some((t) => tracks[t]?.test(j.title)) ||
    keywords.some((s) => j.title.toLowerCase().includes(s))
  );
}
export function salary(j) {
  const money = (v) =>
    new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: /^[A-Z]{3}$/.test(j.currency) ? j.currency : 'USD',
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(v);
  return j.min ? money(j.min) + (j.max && j.max !== j.min ? ' – ' + money(j.max) : '') : 'Not listed';
}
export function normalize(source, board, data, decode = (s) => s) {
  const list = Array.isArray(data) ? data : data.jobs || [];
  const jobs = [];
  for (const raw of list) {
    if (raw.isListed === false || raw.internal_job_id === null) continue;
    const link = safeUrl(raw.absolute_url || raw.jobUrl || raw.hostedUrl || raw.applyUrl);
    const title = String(raw.title || raw.text || '').trim();
    if (!title || !link) continue;
    const comp =
      raw.salaryRange ||
      raw.compensation?.summaryComponents?.find(
        (v) => v.compensationType === 'Salary' && v.interval === '1 YEAR',
      ) ||
      {};
    const annual = comp.interval === 'per-year' || comp.interval === '1 YEAR';
    let min = annual ? comp.min || comp.minValue : null,
      max = annual ? comp.max || comp.maxValue : null;
    const pay = raw.pay_input_ranges?.[0];
    if (pay?.min_cents && pay?.max_cents && /year|annual/i.test(pay.title || '')) {
      min = pay.min_cents / 100;
      max = pay.max_cents / 100;
    }
    const location = raw.location?.name || raw.categories?.location || raw.location || 'Unlisted';
    const workplace = String(raw.workplaceType || '').toLowerCase();
    const mode =
      workplace === 'hybrid'
        ? 'Hybrid'
        : workplace === 'remote' || raw.isRemote === true
          ? 'Remote'
          : /^on.?site$/.test(workplace)
            ? 'On-site'
            : 'Unlisted';
    const content = [
      raw.descriptionPlain || decode(raw.content || raw.description || ''),
      ...(raw.lists || []).map((l) => decode(l.text + '\n' + l.content)),
      raw.additionalPlain || decode(raw.additional || ''),
    ]
      .filter(Boolean)
      .join('\n');
    jobs.push({
      source,
      board,
      title,
      company: raw.company_name || board.slice(0, 1).toUpperCase() + board.slice(1),
      location: String(location),
      mode,
      url: link,
      min: min || null,
      max: max || null,
      currency: comp.currency || comp.currencyCode || pay?.currency_type || '',
      description: content.slice(0, 45000),
      published: raw.publishedAt || raw.first_published || null,
      postingId: String(raw.id || ''),
    });
  }
  return jobs;
}
export function plain(html) {
  const chars = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ' };
  return String(html)
    .replace(
      /&(lt|gt|amp|quot|apos|nbsp|#\d{1,6}|#x[\da-f]{1,5});/gi,
      (m, c) =>
        chars[c] ||
        (c.startsWith('#')
          ? String.fromCodePoint(parseInt(c.slice(c[1] === 'x' ? 2 : 1), c[1] === 'x' ? 16 : 10))
          : m),
    )
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/?(p|li|ul|ol|h[1-6]|br|div|tr)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .trim();
}
export function csvRead(text) {
  const rows = [];
  let row = [],
    cell = '',
    quote = false;
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i <= clean.length; i++) {
    const c = clean[i] ?? '\n';
    if (c === '"') {
      if (quote && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else quote = !quote;
    } else if (!quote && (c === ',' || c === '\n')) {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') {
        if (row.some(Boolean)) rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  return rows;
}
export function exportCSV(rows) {
  const col = (value) => {
    let s = String(value ?? '');
    if (/^\s*[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return rows.map((row) => row.map(col).join(',')).join('\r\n');
}
export async function pool(tasks, limit = 3) {
  let next = 0;
  const result = new Array(tasks.length);
  await Promise.all(
    Array.from({ length: Math.min(limit, tasks.length) }, async () => {
      while (next < tasks.length) {
        const i = next++;
        try {
          result[i] = { value: await tasks[i]() };
        } catch (error) {
          result[i] = { error: error.message || String(error) };
        }
      }
    }),
  );
  return result;
}

export function parsePosting(value) {
  const url = safeUrl(value);
  if (!url) return null;
  const u = new URL(url);
  const seg = u.pathname.split('/').filter(Boolean);
  const green = ['boards.greenhouse.io', 'job-boards.greenhouse.io', 'job-boards.eu.greenhouse.io'];
  let source, board, id;
  if (green.includes(u.hostname)) {
    source = 'Greenhouse';
    if (seg[1] === 'jobs') {
      [board, , id] = seg;
    } else if (seg[0] === 'embed') {
      board = u.searchParams.get('for');
      id = u.searchParams.get('token');
    }
  } else if (u.hostname === 'jobs.lever.co' || u.hostname === 'jobs.ashbyhq.com') {
    source = u.hostname === 'jobs.lever.co' ? 'Lever' : 'Ashby';
    [board, id] = seg;
  }
  if (!source || !/^[A-Za-z0-9_-]{1,65}$/.test(board || '') || !/^[A-Za-z0-9_-]{1,100}$/.test(id || ''))
    return { url };
  return { url, source, board, id };
}
export function findPosting(p, data) {
  const matches = normalize(p.source, p.board, data, plain);
  return matches.find((j) => {
    const other = parsePosting(j.url);
    return (
      (other?.board === p.board && other?.id === p.id) ||
      new URL(j.url).searchParams.get('gh_jid') === p.id ||
      j.url === p.url
    );
  });
}
