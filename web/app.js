import { device } from './storage.js';
import {
  rounds,
  milestones,
  defaultRound,
  topics,
  inferTrack,
  script,
  coach,
  coachPrompt,
} from './interview.js';
import {
  parsePosting,
  findPosting,
  tracks,
  rank,
  requirements,
  skills,
  tailor,
  filterIssues,
  keyOf,
  safeUrl,
  salary,
  wanted,
  normalize,
  plain,
  pool,
  csvRead,
  exportCSV,
} from './engine.js';
import { sampleProfile, samples } from './sample.js';
import { icon as I } from './icons.js';
import { readText, download } from './imports.js';

const $ = (s) => document.querySelector(s);
const el = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x],
  );
const act = (a, label, i = '', css = 'btn', id = '') =>
  `<button type="button" data-act="${a}" data-id="${esc(id)}" class="${css}">${i ? I(i, 17) : ''}${label}</button>`;
const symbol = (a, title, i, id = '', cls = '') =>
  `<button type="button" aria-label="${esc(title)}" title="${esc(title)}" data-act="${a}" data-id="${esc(id)}" class="iconbtn ${cls}">${I(i, 18)}</button>`;
const msg = (t, kind = '', icon = 'Info') =>
  `<div class="notice ${kind}">${I(icon, 18)}<span>${t}</span></div>`;
const blank = (h, p, button = '', icon = 'Search') =>
  `<div class="empty">${I(icon, 32)}<h3>${h}</h3><p>${p}</p>${button}</div>`;
const select = (id, choices, v, aria) =>
  `<select id="${id}" aria-label="${aria}">${choices.map(([a, b]) => `<option value="${esc(a)}" ${v === a ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`;
const input = (lbl, id, v = '', hint = '', type = 'text', attrs = '') =>
  `<label>${lbl}<input type="${type}" id="${id}" value="${esc(v)}" placeholder="${esc(hint)}" ${attrs}></label>`;
const check = (name, v, yes, cls = 'check') =>
  `<label class="${cls}"><input type="checkbox" name="${name}" value="${esc(v)}" ${yes ? 'checked' : ''}>${esc(v)}</label>`;
const checked = (name) =>
  Array.from(document.querySelectorAll('input[name="' + name + '"]:checked'), (n) => n.value);
const get = (id) => el(id).value.trim();
const pct = (n) => (n == null ? '—' : n + '%');
const pill = (s, c = '') => `<span class="pill ${c}">${esc(s)}</span>`;
const uid = () => crypto.randomUUID();
const modeList = ['Remote', 'Hybrid', 'On-site'];
const boardPresets = {
  Greenhouse: 'figma, stripe, cloudflare',
  Ashby: 'notion, ramp',
  Lever: 'palantir, zoox',
};
const colors = {
  Strong: '#6454d8',
  Possible: '#24ae91',
  Review: '#f1a649',
  Stretch: '#e17683',
  Unscored: '#bec6d7',
};
const groupNames = {
  Strong: 'Strong match',
  Possible: 'Possible match',
  Review: 'Needs review',
  Stretch: 'Stretch',
  Unscored: 'Unscored',
};
const stageName = {
  ...milestones,
  saved: 'Saved',
  review: 'In review',
  prepared: 'Draft approved',
  applied: 'Applied by you',
  archived: 'Archived',
};
const defaultPrefs = () => ({
  tracks: Object.keys(tracks),
  keywords: '',
  location: '',
  min: null,
  modes: [],
  sources: [],
  boards: { ...boardPresets },
});
const emptyProfile = () => ({ name: '', email: '', phone: '', resume: '', facts: '' });
const fresh = () => ({ profile: emptyProfile(), jobs: [], prefs: defaultPrefs(), search: null });
let demo = { ...fresh(), jobs: samples(), profile: { ...sampleProfile } },
  live = fresh();
let runtime = { mode: 'web', sync: false },
  records = [],
  view = 'matches',
  sample = true,
  showMissing = false,
  sort = 'score',
  q = '',
  group = '',
  source = '',
  mode = '',
  hideConflicts = false,
  page = 0,
  cache = new Map(),
  session = [],
  persist = false,
  searching = false,
  syncOn = false,
  noticeTimer;
const state = () => (sample ? demo : live);
const profile = () => state().profile;
const job = (id) => state().jobs.find((j) => j.id === id);
const calculate = (j) => {
  if (!cache.has(j.id)) {
    const r = rank(j, profile());
    const f = filterIssues(j, state().prefs);
    cache.set(j.id, {
      ...r,
      ...f,
      group: (f.hard.length || f.check.length) && r.score !== null ? 'Review' : r.group,
    });
  }
  return cache.get(j.id);
};
const dialog = el('dialog');
function notify(text) {
  const n = el('message');
  n.hidden = false;
  n.textContent = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (n.hidden = true), 4300);
}
function modal(title, body, actions = '', drawer = false) {
  dialog.className = drawer ? 'drawer' : '';
  dialog.innerHTML = `<div class="dialoghead between"><h2 id="dialogTitle">${esc(title)}</h2>${symbol('close', 'Close', 'X')}</div><div class="dialogbody stack">${body}<div role="alert" class="error" id="error" hidden></div></div>${actions ? '<div class="dialogfoot">' + actions + '</div>' : ''}`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
function error(text) {
  if (dialog.open && el('error')) {
    el('error').textContent = text;
    el('error').hidden = false;
    el('error').scrollIntoView({ block: 'nearest' });
  } else notify(text);
}
const cancel = act('close', 'Cancel');
const safeLink = (j) =>
  safeUrl(j.url)
    ? `<a class="btn" href="${esc(safeUrl(j.url))}" target="_blank" rel="noopener noreferrer">${I('Globe', 16)}Employer page</a>`
    : '';
const title = (h, sub, buttons = '') =>
  `<div class="between heading"><div><h1>${h}</h1><p>${sub}</p></div><div class="actions">${buttons}</div></div>`;
const logo = (j, tiny = false) =>
  `<span class="${tiny ? 'tinylogo' : 'mainlogo'}" style="background:${/^#[a-f0-9]{6}$/i.test(j.color) ? j.color : ['#5447c4', '#247c75', '#355d93', '#944c7b', '#397274'][(j.company.charCodeAt(0) || 0) % 5]}">${j.logo ? I(j.logo, tiny ? 17 : 23) : esc(j.company.slice(0, 2).toUpperCase())}</span>`;
const jobName = (j) =>
  `<span class="jobname">${logo(j)}<span><b>${esc(j.title)}</b><small>${esc(j.company)}</small></span></span>`;
const tagScore = (r) =>
  `<span class="score ${r.group}">${pct(r.score)}${r.score != null ? `<span class="rail"><i style="width:${r.score}%;background:${colors[r.group]}"></i></span>` : ''}</span>`;
const human = (n) => (n < 1000 ? Math.round(n) + ' ms' : (n / 1000).toFixed(1) + ' s');
function cleanFilters() {
  q = group = mode = source = '';
  hideConflicts = false;
  page = 0;
  sort = 'score';
}
function home(v = 'matches') {
  stopVoice();
  view = v;
  cleanFilters();
  render();
  window.scrollTo(0, 0);
}
function real() {
  practiceState = null;
  sample = false;
  session = [];
  cache.clear();
  cleanFilters();
  try {
    localStorage.setItem('rb-start', 'live');
  } catch {}
}
function findStart() {
  return act('find', 'Find jobs', 'Search', 'btn primary');
}
function storeLocal() {
  if (sample || !persist) return;
  device('save', live).catch(() => notify('Device save failed. Your changes are in this tab only.'));
}
async function setPersistence(enabled) {
  if (enabled) await device('save', live);
  else if (persist) await device('remove');
  localStorage.removeItem('rb-v1');
  persist = enabled;
}
async function idFor(j) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(keyOf(j)));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function pull() {
  if (!runtime.sync || !syncOn) return;
  const r = await fetch('/api/status');
  if (!r.ok) throw Error('Status sync unavailable.');
  records = await r.json();
  const index = new Map(records.map((r) => [r.job, r]));
  for (const j of live.jobs) {
    const s = index.get(j.ref);
    if (!s || s.updated <= (j.updated || 0)) continue;
    // Sync never grants permission to run or transfers a draft.
    j.stage = s.stage;
    j.approved = false;
    session = session.filter((entry) => entry.j.id !== j.id);
    j.updated = s.updated;
  }
  storeLocal();
}
async function mark(j, stage) {
  j.stage = stage;
  j.updated = Date.now();
  storeLocal();
  if (sample || !syncOn || !runtime.sync) return;
  try {
    const data = { job: j.ref || (await idFor(j)), score: calculate(j).score, stage };
    const res = await fetch('/api/status', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw Error();
    const row = { ...data, ...(await res.json()) };
    j.updated = row.updated;
    records = [row, ...records.filter((x) => x.job !== row.job)];
    storeLocal();
  } catch {
    notify('Stage saved here. Sync failed.');
  }
}
function chrome() {
  const n = state().jobs.filter((j) => j.stage === 'saved').length;
  const navs = [
    ['matches', 'Job matches', 'LayoutDashboard'],
    ['saved', 'Saved jobs', 'Bookmark', n],
    ['applications', 'Applications', 'BriefcaseBusiness'],
    ['practice', 'Interview prep', 'AudioLines'],
    ['reports', 'Reports', 'ChartNoAxesCombined'],
    ['sources', 'Job sources', 'Globe'],
    ['profile', 'My profile', 'UserRound'],
  ];
  const showName = sample ? 'Sample profile' : profile().name || 'My workspace';
  el('sidebar').innerHTML = `<div class="brand"><img src="/mark.svg" alt="">Roleboard</div>
  <nav aria-label="Workspace navigation">${navs.map(([id, label, ic, count], i) => `${i === 0 ? '<div class="caption">Workspace</div>' : i === 5 ? '<div class="caption">Preferences</div>' : ''}<button class="nav ${view === id ? 'chosen' : ''}" ${view === id ? 'aria-current="page"' : ''} data-act="nav" data-id="${id}">${I(ic)}${label}${count ? '<span>' + count + '</span>' : ''}</button>`).join('')}</nav>
  <div class="sidebottom"><button class="privacy" data-act="privacy"><span class="row">${I('ShieldCheck', 18)} Privacy controls</span><small>${persist ? 'Saved on this device' : 'Documents stay in memory'}</small></button>
  <button class="person" data-act="workspace"><span class="avatar">${sample ? 'AM' : I('UserRound', 18)}</span><span class="flex"><b>${esc(showName)}</b><small>${sample ? 'Demo workspace' : 'Personal workspace'}</small></span>${I('ChevronsUpDown', 16)}</button></div>`;
  el('bar').innerHTML =
    `<div class="row crumb">${symbol('menu', 'Open navigation', 'Menu', '', 'mobile')}<span>Workspace</span>${I('ChevronRight', 15)}<b>${navs.find((n) => n[0] === view)?.[1] || 'Overview'}</b></div>
  <div class="row actionset">${sample ? `<span class="tag gold">${I('Layers3', 15)}Sample data</span>${act('real', 'My workspace', '', 'btn small')}` : `<button class="tag ${syncOn ? 'mint' : 'violet'}" data-act="privacy">${I(syncOn ? 'Cloud' : 'LockKeyhole', 15)}${syncOn ? 'Status sync on' : 'Device only'}</button>`}${symbol('help', 'How Roleboard works', 'CircleHelp')}</div>`;
}
function charts(list) {
  const bins = Object.keys(colors)
    .map((k) => [k, list.filter((j) => calculate(j).group === k).length])
    .filter(([k, n]) => n || k !== 'Unscored');
  let sum = 0;
  const fill = list.length
    ? 'conic-gradient(' +
      bins
        .map(([k, n]) => {
          const from = sum;
          sum += (n * 100) / list.length;
          return colors[k] + ' ' + from + '% ' + sum + '%';
        })
        .join(',') +
      ')'
    : '#eeeef7';
  const counts = new Map();
  for (const j of list) {
    const r = calculate(j);
    for (const v of showMissing ? r.gaps : r.rows) counts.set(v.key, (counts.get(v.key) || 0) + 1);
  }
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
  return `<div class="cards">
  <section class="block"><div class="between"><div class="cardtitle">Match breakdown ${symbol('scoring', 'How coverage works', 'Info')}</div>${group ? act('group', 'Show all', '', 'linkbtn', '') : '<span class="meta">All roles</span>'}</div>
  <div class="donutarea"><div class="donut" style="background:${fill}"><div><strong>${list.length}</strong><small>Total jobs</small></div></div>
   <div class="legend">${bins.map(([k, n]) => `<button data-act="group" data-id="${k}" aria-pressed="${group === k}" class="${group === k ? 'picked' : ''}"><i class="dot" style="background:${colors[k]}"></i>${groupNames[k]}<b>${n}</b></button>`).join('')}</div></div></section>
  <section class="block"><div class="between"><div class="cardtitle">Skills in demand</div><div class="seg">${act('demand', 'All skills', '', !showMissing ? 'on' : '')}${act('gaps', 'Gaps', '', showMissing ? 'on' : '')}</div></div>
   <div class="skillbars">${top.length ? top.map(([key, num]) => `<button class="skillbar" data-act="skill" data-id="${esc(key)}" title="${esc(key)} in ${num} of ${list.length} postings"><span>${esc(key)}</span><span class="rail"><i style="width:${(num / list.length) * 100}%"></i></span><b>${Math.round((num / list.length) * 100)}%</b></button>`).join('') : '<p class="notes">No matching skills in these postings.</p>'}</div>
  </section></div>`;
}
function filtered(list) {
  let results = list.filter((j) => {
    const r = calculate(j);
    return (
      (!group || r.group === group) &&
      (!mode || j.mode === mode) &&
      (!source || j.source === source) &&
      (!hideConflicts || !r.hard.length) &&
      (!q ||
        [j.title, j.company, j.location, j.description]
          .join(' ')
          .toLowerCase()
          .includes(q.toLowerCase()))
    );
  });
  const penalty = (r) => (r.hard.length ? 2 : r.check.length ? 1 : 0);
  const by = {
    score: (a, b) =>
      penalty(calculate(a)) - penalty(calculate(b)) ||
      (calculate(b).score ?? -1) - (calculate(a).score ?? -1),
    salary: (a, b) => (b.min || 0) - (a.min || 0),
    company: (a, b) => a.company.localeCompare(b.company),
    recent: (a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0),
  };
  return results.sort(by[sort]);
}
const listView = () =>
  state().jobs.filter((j) =>
    view === 'saved'
      ? j.stage === 'saved'
      : j.stage !== 'archived' &&
        !Object.hasOwn(milestones, j.stage) &&
        (!state().search || !j.lastSeen || j.lastSeen === state().search.at || !!j.stage),
  );
function renderTable() {
  const list = filtered(listView());
  const per = 12,
    pages = Math.ceil(list.length / per);
  page = Math.min(Math.max(0, page), Math.max(0, pages - 1));
  el('jobCount').textContent = list.length;
  el('results').innerHTML = list.length
    ? `<table class="jobs"><thead><tr><th>Job title</th><th>Location</th><th class="hide-small">Annual pay</th><th>Fit</th><th class="hide-mid">Category</th><th aria-label="Save"></th></tr></thead>
  <tbody>${list
    .slice(page * per, page * per + per)
    .map((j) => {
      const r = calculate(j);
      return `<tr data-act="detail" data-id="${j.id}"><td><button data-act="detail" data-id="${j.id}">${jobName(j)}</button></td>
      <td>${esc(j.location)}<small>${esc(j.mode)}</small></td><td class="money hide-small">${esc(salary(j))}</td>
      <td>${tagScore(r)}</td><td class="hide-mid">${pill(r.hard.length ? 'Conflict' : groupNames[r.group], r.hard.length ? 'gold' : r.group)}</td>
      <td>${['review', 'prepared'].includes(j.stage) ? symbol('draft', 'Open draft', 'FileText', j.id, 'activeicon') : symbol('bookmark', j.stage === 'saved' ? 'Remove bookmark' : 'Save job', 'Bookmark', j.id, j.stage === 'saved' ? 'activeicon' : '')}</td></tr>`;
    })
    .join('')}</tbody></table>
  <div class="between tfoot"><small>${page * per + 1}–${Math.min(list.length, (page + 1) * per)} of ${list.length} jobs</small><div class="row">${pages > 1 ? `<button aria-label="Previous results" class="iconbtn" data-act="prev" ${page === 0 ? 'disabled' : ''}>${I('ChevronLeft')}</button>${page + 1} / ${pages}<button aria-label="Next results" class="iconbtn" data-act="next" ${page + 1 >= pages ? 'disabled' : ''}>${I('ChevronRight')}</button>` : ''}${act('export', 'Export CSV', 'Download', 'linkbtn')}</div></div>`
    : blank(
        'No matching jobs',
        'Adjust your filters or try another search.',
        act('clear', 'Clear filters', 'RotateCcw'),
      );
}
function matches() {
  const saved = view === 'saved',
    list = listView(),
    s = state().search;
  let body = title(
    saved ? 'Saved jobs' : 'Job matches',
    saved ? 'Your shortlist for closer review.' : 'Compare opportunities against your experience.',
    act('import', 'Import job', 'Plus') + findStart(),
  );
  if (!sample && s && !saved)
    body += `<div class="between mb notes">${act('nav', esc(s.total) + ' postings checked · ' + s.added + ' new · ' + human(s.time) + (s.failed ? ' · ' + s.failed + ' boards failed' : ''), 'Timer', 'linkbtn', 'reports')}${act('find', 'Edit search', 'SlidersHorizontal', 'linkbtn')}</div>`;
  if (!list.length) {
    body +=
      '<div class="block">' +
      blank(
        saved ? 'No saved jobs' : s ? 'No matching opportunities yet' : 'Start your job search',
        saved
          ? 'Bookmark a role from Job matches to add it here.'
          : s
            ? 'Review the source report, broaden role titles or add a company board.'
            : 'Choose employer boards and roles. Your résumé is optional until you want a score.',
        saved
          ? act('nav', 'View matches', '', 'btn primary', 'matches')
          : s
            ? act('nav', 'Source report', 'ChartColumn', 'btn primary', 'reports')
            : findStart(),
        saved ? 'Bookmark' : 'Search',
      ) +
      '</div>';
    el('main').innerHTML = body;
    return;
  }
  if (!profile().resume)
    body +=
      '<div class="mb">' +
      msg('These listings are unscored. Add your résumé in My profile for evidence-based matching.') +
      '</div>';
  if (!saved) body += charts(list);
  body += `<section class="block tablewrap"><div class="toolbar between"><div class="row tight"><h2>${saved ? 'Shortlist' : 'Opportunities'}</h2><span id="jobCount" class="count"></span></div>
  <div class="controls"><label class="search">${I('Search', 17)}<input id="search" value="${esc(q)}" aria-label="Search jobs" placeholder="Search jobs or skills"></label>
  ${act('filter', 'Filters' + (group || source || mode || hideConflicts ? ' •' : ''), 'SlidersHorizontal', 'btn')}
  ${select(
    'sort',
    [
      ['score', 'Best match'],
      ['salary', 'Highest pay'],
      ['company', 'Company A–Z'],
      ['recent', 'Latest posted'],
    ],
    sort,
    'Sort listings',
  )}</div>
  ${
    group || source || mode || hideConflicts
      ? `<div class="row" style="width:100%">${[
          groupNames[group],
          source,
          mode,
          hideConflicts ? 'Hide conflicts' : '',
        ]
          .filter(Boolean)
          .map((s) => pill(s, 'violet'))
          .join('')}${act('clear', 'Clear filters', '', 'linkbtn')}</div>`
      : ''
  }</div><div id="results"></div></section>`;
  el('main').innerHTML = body;
  renderTable();
  el('search').oninput = (e) => {
    q = e.target.value;
    page = 0;
    renderTable();
  };
  el('sort').onchange = (e) => {
    sort = e.target.value;
    page = 0;
    renderTable();
  };
}
function render() {
  chrome();
  if (['matches', 'saved'].includes(view)) matches();
  else if (view === 'profile') profileView();
  else if (view === 'sources') sources();
  else if (view === 'reports') reports();
  else if (view === 'practice') practice();
  else queueView();
}

const selectBoards = (
  p,
) => `<div class="between"><h3>Employer boards</h3>${act('allboards', 'Select all', '', 'linkbtn')}</div>
<div class="boardlist">${Object.entries(p.boards)
  .map(
    ([src, boards]) =>
      `<div class="boardcard">${check('source', src, p.sources.includes(src))}<input aria-label="${src} board names" type="text" value="${esc(boards)}" id="board${src}"></div>`,
  )
  .join('')}</div>
<small>Enter comma-separated employer board names or paste the employer’s board URL. The names above are editable examples. Only checked sources run.</small>`;
function searchEditor(p) {
  return `<h3>Role families</h3><div class="choices">${Object.keys(tracks)
    .map((t) => check('track', t, p.tracks.includes(t), 'selectbox'))
    .join('')}</div>
 ${input('Additional job titles', 'keywords', p.keywords, 'Separate titles with commas')}
 ${input('Exclude titles containing', 'exclude', p.exclude, 'Optional, e.g. principal, intern')}
 <div class="two">${input('Preferred locations', 'location', p.location, 'Cities or regions') + input('Minimum annual pay (USD)', 'min', p.min, 'No minimum', 'number', 'min="0"')}</div>
 <div class="stack tight"><b class="formlabel">Work arrangement</b><div class="choices">${modeList.map((m) => check('workmode', m, p.modes.includes(m), 'selectbox')).join('')}</div></div>
 <small>Blank preferences leave that filter open. Unknowns stay visible. Pay and workplace conflicts are flagged for review.</small>
 <div class="line"></div>${selectBoards(p)}`;
}
function sources() {
  el('main').innerHTML =
    title('Job sources', 'Set up your personal search across employer job boards.') +
    `<div class="block pad stack" style="max-width:850px">
 ${searchEditor(live.prefs)}<div class="actions">${act('saveprefs', 'Save preferences', 'Save') + act('run', 'Search boards', 'Search', 'btn primary')}</div><div id="findError" class="error" role="alert"></div></div>`;
}
function searchDialog() {
  modal(
    'Find jobs',
    `<p class="notes">Search current employer postings across your selected boards. Matching runs on your device.${sample ? ' Results open in your personal workspace.' : ''}</p>${searchEditor(live.prefs)}`,
    cancel + act('run', 'Search boards', 'Search', 'btn primary'),
  );
}
function getPrefs() {
  const p = {
    tracks: checked('track'),
    modes: checked('workmode'),
    min: Number(get('min')) || null,
    location: get('location'),
    keywords: get('keywords'),
    exclude: get('exclude'),
    sources: checked('source'),
    boards: {},
  };
  if (p.min < 0 || p.min > 100000000) throw Error('Enter a valid annual salary.');
  for (const src of Object.keys(boardPresets)) {
    const boards = [
      ...new Set(
        get('board' + src)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((v) => {
            if (!v.startsWith('https://')) return v;
            const u = new URL(v),
              root = {
                Greenhouse: ['job-boards.greenhouse.io', 'boards.greenhouse.io'],
                Lever: ['jobs.lever.co'],
                Ashby: ['jobs.ashbyhq.com'],
              }[src];
            if (!root.includes(u.hostname)) throw Error('Choose the correct source for ' + v);
            return u.pathname.split('/')[1];
          }),
      ),
    ];
    if (p.sources.includes(src) && (!boards.length || boards.some((v) => !/^[\w-]{1,65}$/.test(v))))
      throw Error('Enter valid ' + src + ' board names, such as ' + boardPresets[src] + '.');
    p.boards[src] = boards.join(', ');
  }
  if (!p.sources.length) throw Error('Choose at least one source to search.');
  if (p.sources.reduce((n, s) => n + p.boards[s].split(',').length, 0) > 24)
    throw Error('Use up to 24 boards per search.');
  return p;
}
async function publicBoard(source, board, prefs, signal) {
  const res = await fetch('/api/board?' + new URLSearchParams({ source, board }), { signal });
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error || 'Unable to reach this board.');
  const data = await res.json();
  return await new Promise((resolve, reject) => {
    const worker = new Worker('/parse-worker.js', { type: 'module' });
    const timer = setTimeout(() => finish({ error: 'Parsing timeout' }), 18000);
    const abort = () => finish({ error: 'Canceled' });
    function finish(d) {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener('abort', abort);
      if (d.error) reject(Error(d.error));
      else resolve(d);
    }
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = (e) => finish(e.data);
    worker.onerror = () => finish({ error: 'This browser could not run the job parser.' });
    worker.postMessage({ source, board, data, prefs });
  });
}
let controller;
async function search() {
  if (searching) return;
  const prefs = getPrefs();
  live.prefs = prefs;
  searching = true;
  controller = new AbortController();
  const signal = controller.signal,
    start = performance.now();
  const tasks = prefs.sources.flatMap((source) =>
    prefs.boards[source].split(', ').map((board) => ({ source, board })),
  );
  const seen = new Map(live.jobs.map((j) => [keyOf(j), j]));
  const report = {
    rows: [],
    total: 0,
    added: 0,
    failed: 0,
    time: 0,
    found: 0,
    duplicates: 0,
    at: Date.now(),
  };
  modal(
    'Searching employer boards',
    `<div class="progressline"><i id="scanBar" style="width:0"></i></div><div class="between"><b id="scanProgress" role="status">0 of ${tasks.length} boards</b><span class="meta">Up to four at a time</span></div><div id="scanRows" class="stack tight"></div>`,
    act('stop', 'Stop search', 'CircleStop'),
  );
  const hardStop = setTimeout(() => controller?.abort(), 65000);
  await pool(
    tasks.map(({ source, board }) => async () => {
      if (signal.aborted) return;
      const t = performance.now(),
        rec = { source, board, total: 0, matches: 0 };
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(22000)]);
      try {
        const data = await publicBoard(source, board, prefs, deadline);
        rec.total = data.total;
        rec.matches = data.jobs.length;
        report.total += data.total;
        report.found += data.jobs.length;
        await Promise.all(
          data.jobs.map(async (j) => {
            const k = keyOf(j);
            const old = seen.get(k);
            if (old) {
              report.duplicates++;
              if (old.description !== j.description) {
                old.description = j.description;
                old.req = j.req;
                old.min = j.min;
                old.max = j.max;
                old.currency = j.currency;
                old.mode = j.mode;
                old.location = j.location;
                if (old.stage === 'prepared' || old.stage === 'review') {
                  old.stage = 'review';
                  old.approved = false;
                  old.changed = true;
                }
              }
              if (old.linkOnly) {
                Object.assign(old, {
                  ...j,
                  id: old.id,
                  ref: old.ref,
                  stage: old.stage,
                  linkOnly: false,
                });
              }
              old.lastSeen = report.at;
              return;
            }
            j.id = uid();
            j.lastSeen = report.at;
            seen.set(k, j);
            j.ref = await idFor(j);
            const s = records.find((r) => r.job === j.ref);
            if (s) {
              j.stage = s.stage;
              j.updated = s.updated;
            }
            live.jobs.push(j);
            report.added++;
          }),
        );
      } catch (e) {
        rec.error = signal.aborted ? 'Stopped' : e.name === 'TimeoutError' ? 'Timed out' : e.message;
        report.failed++;
      }
      rec.time = performance.now() - t;
      report.rows.push(rec);
      if (el('scanBar')) {
        el('scanBar').style.width = (100 * report.rows.length) / tasks.length + '%';
        el('scanProgress').textContent = report.rows.length + ' of ' + tasks.length + ' boards';
        el('scanRows').insertAdjacentHTML('afterbegin', boardRow(rec));
      }
    }),
    4,
  );
  clearTimeout(hardStop);
  report.time = performance.now() - start;
  report.stopped = signal.aborted;
  live.search = report;
  searching = false;
  controller = null;
  real();
  storeLocal();
  dialog.close();
  home();
  notify(
    report.stopped
      ? 'Search stopped. Completed results kept.'
      : report.added +
          ' new jobs. ' +
          report.duplicates +
          ' duplicate postings merged.' +
          (report.failed ? ' Review the source report for failures.' : ''),
  );
}
function boardRow(r) {
  return `<div class="detailrow">${I(r.error ? 'CircleAlert' : 'CircleCheck', 18)}<div class="flex"><b>${esc(r.board)}</b> <small>${esc(r.source)}</small><p>${r.error ? esc(r.error) : r.matches + ' matching titles out of ' + r.total + ' postings'}</p></div><small>${human(r.time)}</small></div>`;
}
function filters() {
  const opts = (a) => [['', 'All'], ...a.map((v) => [v, v])];
  modal(
    'Filter opportunities',
    `<label>Fit category${select('category', [['', 'All categories'], ...Object.entries(groupNames)], group, 'Category')}</label><label>Work arrangement${select('work', opts([...modeList, 'Unlisted']), mode, 'Work arrangement')}</label><label>Source${select('provider', opts([...new Set(listView().map((j) => j.source))]), source, 'Source')}</label>${check('conflicts', 'Hide confirmed pay and workplace conflicts', hideConflicts)}`,
    act('clear', 'Clear') + act('applyfilters', 'Apply filters', '', 'btn primary'),
  );
}
function profileView() {
  const p = live.profile;
  el('main').innerHTML =
    title('My profile', 'Your verified facts are the only source for résumé edits.') +
    `<section class="block pad stack" style="max-width:850px">
 ${msg('Documents are read in this browser. ' + (persist ? 'This device saves your workspace.' : 'Changes disappear on refresh unless you enable device storage.'), '', 'ShieldCheck')}
 <div class="two">${input('Full name', 'fullName', p.name, 'As it should appear') + input('Email address', 'email', p.email, 'Email', 'email')}</div>
 ${input('Phone', 'phone', p.phone, 'Optional', 'tel')}
 <label class="drop">${I('Upload', 19)}Read résumé<input type="file" id="file" accept=".pdf,.docx,.txt,.md"></label>
 <label>Master résumé<textarea id="resume" rows="10" maxlength="100000" placeholder="Paste your résumé or import a document. Check the extracted text before saving.">${esc(p.resume)}</textarea></label>
 <label>Additional verified experience <small>One fact per line. Include context for each tool or result.</small><textarea id="facts" rows="4" placeholder="Only include claims you can support.">${esc(p.facts)}</textarea></label>
 ${check('confirmed', 'I checked this résumé and the supporting facts for accuracy.', false)}
 ${check('persist', 'Keep my documents and jobs in this browser on this device.', persist)}
 <div class="error" id="profileError" role="alert"></div>
 <div class="row">${act('saveprofile', 'Save profile', 'Save', 'btn primary') + act('privacy', 'Storage settings', 'ShieldCheck', 'btn')}</div></section>`;
  el('file').onchange = async (e) => {
    if (!e.target.files[0]) return;
    el('profileError').textContent = 'Reading file…';
    try {
      const text = await readText(e.target.files[0]);
      el('resume').value = text;
      el('profileError').textContent = '';
      notify('Review extracted text before saving.');
    } catch (err) {
      el('profileError').textContent = err.message;
    }
  };
}
async function saveProfile() {
  if (!get('resume') || !checked('confirmed').length)
    throw Error('Enter your résumé and confirm the facts first.');
  if (!el('email').checkValidity()) throw Error('Check the email address.');
  const p = {
    name: get('fullName'),
    email: get('email'),
    phone: get('phone'),
    resume: get('resume'),
    facts: get('facts'),
  };
  if (JSON.stringify(live.profile) !== JSON.stringify(p)) {
    live.jobs.forEach((j) => {
      if (j.stage === 'prepared') j.stage = 'review';
      j.approved = false;
      if (j.draft) j.changed = true;
    });
  }
  live.profile = p;
  await setPersistence(!!checked('persist').length);
  real();
  home();
  notify('Profile saved. Recheck existing drafts after any changes.');
}
function importForm(existing = null) {
  modal(
    existing ? 'Complete job details' : 'Import a job',
    `<p class="notes">Paste a job link. Greenhouse, Ashby and Lever board links can fill the details automatically. Other HTTPS links can be saved for later.</p>
  ${input('Posting link', 'url', existing?.url, 'https://…', 'url')}
  <div class="row">${act('lookup', 'Look up job', 'Search', 'btn soft')}${existing ? '' : act('justlink', 'Save link only', 'Bookmark', 'btn')}</div>
  <div id="lookStatus" role="status" class="notes"></div><div class="line"></div>
  <div class="two">${input('Job title', 'role') + input('Company', 'company')}</div>
  <div class="two">${input('Location', 'place', '', 'Unlisted')}<label>Arrangement${select(
    'jobMode',
    ['Unlisted', ...modeList].map((m) => [m, m]),
    'Unlisted',
    'Work arrangement',
  )}</label></div>
  <div class="two">${input('Minimum annual USD', 'payMin', '', 'Optional', 'number') + input('Maximum annual USD', 'payMax', '', 'Optional', 'number')}</div>
  <label>Full description<textarea id="description" rows="7" maxlength="45000" placeholder="Paste the responsibilities, requirements and preferred qualifications."></textarea></label>
  <details><summary>Import several jobs from a CSV</summary><div class="stack tight"><small>Use the columns title, company, description, url, location, mode. Up to 200 rows. Leave the file field empty for a single job.</small><input type="file" id="batch" accept=".csv" aria-label="Import jobs CSV"></div></details>`,
    cancel +
      act('add', existing ? 'Update job' : 'Add to matches', 'Plus', 'btn primary', existing?.id || ''),
  );
  if (existing) {
    el('batch').closest('details').hidden = true;
    if (!existing.linkOnly) {
      for (const [key, v] of Object.entries({
        company: existing.company,
        role: existing.title,
        description: existing.description,
        place: existing.location,
        jobMode: existing.mode,
        payMin: existing.currency === 'USD' ? existing.min : null,
        payMax: existing.currency === 'USD' ? existing.max : null,
      }))
        el(key).value = v || '';
    }
  }
  el('url').oninput = () => {
    el('lookStatus').textContent = '';
    el('lookStatus').dataset.source = '';
  };
}
async function addJob(id) {
  let items = [];
  const file = el('batch').files[0];
  if (file) {
    if (file.size > 2000000) throw Error('Keep the CSV below 2 MB.');
    const [labels, ...rows] = csvRead(await file.text());
    if (!labels || rows.length > 200 || !rows.length)
      throw Error('Choose a CSV with a header and 1–200 jobs.');
    items = rows.map((row) => Object.fromEntries(labels.map((l, i) => [l.toLowerCase(), row[i] || ''])));
  } else
    items = [
      {
        title: get('role'),
        company: get('company'),
        url: get('url'),
        location: get('place'),
        mode: get('jobMode'),
        min: +get('payMin') || null,
        max: +get('payMax') || null,
        description: get('description'),
      },
    ];
  const incoming = [],
    unique = new Set(live.jobs.filter((j) => j.id !== id).map(keyOf));
  for (const [index, item] of items.entries()) {
    const { title, company, url, description, location, mode } = item;
    if (!title?.trim() || !company?.trim() || !description?.trim())
      throw Error('Job ' + (index + 1) + ' needs a title, company and description.');
    if (url && !safeUrl(url)) throw Error('Check the HTTPS link for job ' + (index + 1) + '.');
    if (!file && (item.min < 0 || item.max < 0 || (item.min && item.max && item.min > item.max)))
      throw Error('Check the salary range.');
    const j = {
      title,
      company,
      url: safeUrl(url),
      description: description.slice(0, 45000),
      location: location || 'Unlisted',
      mode: modeList.includes(mode) ? mode : 'Unlisted',
      min: file ? null : item.min,
      max: file ? null : item.max,
      currency: 'USD',
      id: uid(),
      source: file ? 'Manual' : el('lookStatus').dataset.source || 'Manual',
    };
    if (unique.has(keyOf(j))) continue;
    unique.add(keyOf(j));
    j.ref = await idFor(j);
    incoming.push(j);
  }
  if (!incoming.length) throw Error('These jobs are already in your workspace.');
  if (id) {
    const prev = live.jobs.find((j) => j.id === id);
    incoming[0].id = id;
    incoming[0].stage = prev.stage === 'prepared' ? 'review' : prev.stage;
    live.jobs = live.jobs.filter((j) => j.id !== id);
  }
  real();
  live.jobs.push(...incoming);
  storeLocal();
  dialog.close();
  home();
  notify(incoming.length + ' added · ' + (items.length - incoming.length) + ' duplicates skipped.');
}

function detail(j) {
  const r = calculate(j);
  const issues = [...r.hard, ...r.check];
  modal(
    'Job details',
    `${jobName(j)}
 <div class="badges">${pill(j.location) + pill(j.mode) + pill(salary(j)) + pill(j.source, 'violet')}${j.published ? pill(new Date(j.published).toLocaleDateString()) : ''}</div>
 ${!sample && (j.linkOnly || j.source === 'Manual') ? act('complete', 'Edit job details', 'Pencil', 'btn', j.id) : ''}
 ${sample ? msg('Fictional opportunity and example profile. No employer is connected.') : ''}
 ${issues.length ? msg(issues.map(esc).join(' · '), 'warn', 'CircleAlert') : ''}
 <div class="three"><div class="scorebox"><small>Profile fit</small><strong>${pct(r.score)}</strong></div><div class="scorebox"><small>Original résumé</small><strong>${pct(r.before)}</strong></div><div class="scorebox"><small>${j.draft != null ? 'Draft' : 'Projected'}</small><strong>${pct(r.draft)}</strong></div></div>
 <div class="between">${pill(r.hard.length ? 'Preference conflict' : groupNames[r.group], r.group)}${act('scoring', 'Scoring method', 'Info', 'linkbtn', j.id)}</div>
 ${!profile().resume ? msg('Add a résumé in My profile to score this role.') : '<p class="notes">Fit measures supported skill mentions. Verify every match, seniority, years of experience, degree and eligibility against the full description.</p>'}
 <div><div class="between mb"><h3>Evidence by requirement</h3>${act('editreq', 'Edit criteria', 'Pencil', 'linkbtn', j.id)}</div>
 ${r.rows.map((v) => `<div class="detailrow">${v.hit ? '<span style="color:var(--green)">' + I('CircleCheck') + '</span>' : '<span style="color:var(--amber)">' + I('CircleHelp') + '</span>'}<div class="flex"><div class="between"><b>${esc(v.key)}</b><small>${v.kind} · ${v.hit ? v.weight : 0}/${v.weight}</small></div><div class="meta">Job · ${esc(v.quote || 'User-defined criterion')}</div><p>${v.hit ? esc((v.before ? 'Résumé · ' : 'Supporting fact · ') + v.hit) : 'No evidence yet. Verify before claiming.'}</p></div></div>`).join('') || '<p>No known criteria detected. Add them manually to score this job.</p>'}</div>
 <details><summary>Full job description</summary><div class="details">${esc(j.description)}</div></details>
 <div class="actions">${safeLink(j)}${act('practice', 'Practice interview', 'AudioLines', 'btn', j.id)}${act('stage', 'Update stage', 'History', 'btn', j.id)}${j.stage !== 'archived' ? act('archive', 'Archive', 'FolderOpen', 'btn', j.id) : act('bookmark', 'Restore', 'Bookmark', 'btn', j.id)}</div>`,
    (['prepared', 'review'].includes(j.stage) || Object.hasOwn(milestones, j.stage)
      ? ''
      : act('bookmark', j.stage === 'saved' ? 'Remove saved' : 'Save job', 'Bookmark', 'btn', j.id)) +
      (profile().resume
        ? act('draft', j.draft ? 'Review draft' : 'Tailor résumé', 'FileText', 'btn primary', j.id)
        : act('nav', 'Add résumé', 'Upload', 'btn primary', 'profile')),
    true,
  );
}
function editReq(j) {
  const rows = calculate(j).rows;
  const entry = (kind, label) =>
    input(
      label,
      kind,
      rows
        .filter((r) => r.kind === kind)
        .map((r) => r.key)
        .join(', '),
      'Comma-separated terms',
    );
  modal(
    'Review criteria',
    `<p class="notes">Correct the extracted criteria using this job description. Each term matches literally or through a listed synonym.</p>
 ${entry('required', 'Required') + entry('preferred', 'Preferred') + entry('mentioned', 'Other mentions')}
 <details><summary>Full job description</summary><div class="details">${esc(j.description)}</div></details>`,
    act('detail', 'Back', '', 'btn', j.id) +
      act('savereq', 'Save criteria', 'Check', 'btn primary', j.id),
  );
}
function scoring(id) {
  modal(
    'Scoring method',
    `<h3>What the percentages measure</h3><p class="notes">Each distinct required term is worth 2 points. A preferred or unclassified mention is worth 1. Divide supported points by available points and round to the nearest percent.</p>
 <p class="notes">Profile fit uses your original résumé and verified facts. The two résumé scores count only supported terms visible in that version. Repeating keywords earns no extra points. Unsupported additions receive no credit.</p>
 <div class="stack tight">${[
   ['Strong', 'At least 80% with every required term supported.'],
   ['Possible', '55–79% with all required terms supported.'],
   ['Review', 'Unclear filters, preference conflicts, or a required gap at 55% or above.'],
   ['Stretch', 'Below 55% without a preference flag.'],
   ['Unscored', 'No résumé or no scorable terms.'],
 ]
   .map(
     ([tag, label]) =>
       `<div class="detailrow"><span class="dot" style="background:${colors[tag]};margin-top:6px"></span><div><b>${groupNames[tag]}</b><p>${label}</p></div></div>`,
   )
   .join('')}</div>
 ${msg('This is a vocabulary-based estimate of evidence coverage. It can miss context and negations. It cannot predict an interview or an employer’s ATS result.', 'warn')}`,
    id ? act('detail', 'Back to job', '', 'btn primary', id) : act('close', 'Done', '', 'btn primary'),
  );
}
function draft(j) {
  if (!profile().resume) {
    dialog.close();
    home('profile');
    return;
  }

  const text = j.draft ?? tailor(j, profile());
  const r = rank({ ...j, draft: text }, profile());
  modal(
    'Résumé review',
    `${jobName(j)}
 <p class="notes">A local first draft highlights matching skills, reorders related bullet points and adds relevant verified facts. Check the wording and formatting before approval.</p>
 ${j.changed ? msg('Your profile or the posting changed. Rebuild this draft or check every edit.', 'warn') : ''}
 <div class="between"><b id="draftScore">Coverage ${pct(r.before)} to ${pct(r.draft)}</b>${act('regenerate', 'Rebuild draft', 'RotateCcw', 'linkbtn', j.id)}</div>
 <details><summary>View original résumé</summary><div class="details">${esc(profile().resume)}</div></details>
 <label>Tailored résumé<textarea id="draftText" rows="13" maxlength="140000">${esc(text)}</textarea></label>
 <div id="flag" role="status" class="notes"></div>
 ${check('verified', 'I reviewed this exact draft for accuracy.', false)}
 <div class="row">${act('text', 'Download TXT', 'Download', 'btn small', j.id)}${act('print', 'Print or save PDF', 'FileDown', 'btn small', j.id)}</div>`,
    act('saveDraft', 'Save draft', 'Save', 'btn', j.id) +
      act('approve', 'Approve draft', 'Check', 'btn primary', j.id),
    true,
  );
  const checkDraft = () => {
    const updated = rank({ ...j, draft: get('draftText') }, profile());
    const existing = new Set(skills(profile().resume + '\n' + profile().facts));
    const extra = skills(get('draftText')).filter((v) => !existing.has(v));
    el('draftScore').textContent = 'Coverage ' + pct(updated.before) + ' to ' + pct(updated.draft);
    el('flag').textContent = extra.length
      ? 'Check unsupported terms before approval · ' + extra.join(', ')
      : 'Remaining evidence gaps · ' + (updated.gaps.map((g) => g.key).join(', ') || 'None detected');
    el('flag').dataset.block = extra.length ? 'yes' : 'no';
  };
  checkDraft();
  el('draftText').oninput = () => {
    dialog.querySelector('[name=verified]').checked = false;
    checkDraft();
  };
}
function queueView() {
  const list = state().jobs.filter((j) => j.stage && j.stage !== 'saved');
  const prepared = list.filter((j) => j.approved && j.stage === 'prepared');
  el('main').innerHTML =
    title(
      'Applications',
      'Select approved drafts to prepare together on this device.',
      (!sample && prepared.length ? act('watch', 'Watch in Chrome', 'Globe', 'btn') : '') +
        act('prepare', 'Prepare selected', 'Play', 'btn primary'),
    ) +
    `<div class="stack">${msg('Preparation fills separate local review forms. Only you can open an employer’s site, transfer answers and submit.', '', 'ShieldCheck')}
  ${session.length ? '<div class="formqueue" id="sessionList"></div>' : ''}
  <section class="block pad"><div class="between mb"><h2>Application tracker</h2><small>${prepared.length} approved on this device</small></div>
  ${list.map((j) => `<div class="detailrow"><div class="flex"><div class="row">${j.approved && j.stage === 'prepared' ? `<input name="prepare" type="checkbox" value="${j.id}" aria-label="Prepare ${esc(j.title)}">` : ''}<button data-act="detail" data-id="${j.id}">${jobName(j)}</button></div><div class="row mt">${pill(stageName[j.stage], j.stage)}${j.stage === 'prepared' && !j.approved ? '<small>Review this device’s version first</small>' : ''}</div></div><div class="stack tight">${j.stage === 'archived' ? act('bookmark', 'Restore', '', 'btn small', j.id) : act('draft', 'Review draft', 'FileText', 'btn small', j.id)}${j.stage !== 'archived' ? act('stage', 'Update stage', '', 'linkbtn', j.id) + act('practice', 'Practice', '', 'linkbtn', j.id) : ''}</div></div>`).join('') || blank('No drafts yet', 'Open a job, tailor your résumé and save a draft.', act('nav', 'View opportunities', '', 'btn', 'matches'), 'Files')}</section>
  ${syncOn && !sample ? `<section class="block pad"><div class="between"><h3>Synced progress</h3>${act('syncnow', 'Refresh', 'RefreshCw', 'linkbtn')}</div><p class="meta">Only IDs and status with scores sync. Search the same board here to reconnect a posting.</p>${records.map((r) => `<div class="detailrow"><small class="flex">${esc(r.job.slice(0, 9))}</small>${pill(stageName[r.stage], r.stage)}<b>${pct(r.score)}</b></div>`).join('')}</section>` : ''}</div>`;
  if (session.length) showSessions();
}
function showSessions() {
  if (!el('sessionList')) return;
  el('sessionList').innerHTML = session
    .map(
      (s) =>
        `<article class="block pad">${jobName(s.j)}<div id="run${s.j.id}" class="stack tight" role="status"></div></article>`,
    )
    .join('');
  session.forEach(updateSession);
}
function updateSession(s) {
  const dest = el('run' + s.j.id);
  if (!dest) return;
  const j = s.j;
  const fields = [
    ['Full name', profile().name],
    ['Email', profile().email],
    ['Phone', profile().phone],
    ['Résumé', j.draft],
  ];
  dest.innerHTML = `<div class="between">${pill(s.done ? (s.missing.length ? 'Your input needed' : 'Ready for review') : 'Preparing', s.done ? (s.missing.length ? 'gold' : 'mint') : 'violet')}<small>${s.step}/4 fields checked</small></div><div class="progressline"><i style="width:${s.step * 25}%"></i></div>
  ${fields
    .slice(0, s.step)
    .map(
      ([k, v], i) =>
        `<div class="detailrow"><div class="flex"><small>${k}</small><p>${esc(i === 3 ? 'Approved local draft' : v || 'Enter manually')}</p></div>${v ? symbol('copy', 'Copy ' + k, 'Copy', j.id + '|' + i) : ''}</div>`,
    )
    .join('')}
  ${s.done ? `<div class="stack tight">${s.questions?.length ? '<b>Employer questions for you</b>' + s.questions.map((t) => '<div class="notes">' + esc(t) + '</div>').join('') : ''}${s.note ? '<small>' + esc(s.note) + '</small>' : ''}</div><div class="actions">${safeLink(j)}${act('draft', 'Review résumé', '', 'btn small', j.id)}</div><small>No application has been sent. Enter screening answers on the employer’s page.</small>` : ''}`;
}
async function prepare() {
  const ids = checked('prepare');
  if (!ids.length) return notify('Select at least one approved draft in the tracker.');
  session = ids
    .map(job)
    .filter((j) => j?.stage === 'prepared' && j.approved && j.draft)
    .map((j) => ({ j, step: 0, missing: [], done: false }));
  queueView();
  await pool(
    session.map((s) => async () => {
      for (const [n, v] of [profile().name, profile().email, profile().phone, s.j.draft].entries()) {
        if (!session.includes(s) || !s.j.approved) return;
        if (!v) s.missing.push(n);
        s.step = n + 1;
        updateSession(s);
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
      const posting = parsePosting(s.j.url) || {};
      if (
        !sample &&
        s.j.source === 'Greenhouse' &&
        (s.j.board || posting.board) &&
        (s.j.postingId || posting.id)
      ) {
        try {
          const r = await fetch(
            '/api/board?' +
              new URLSearchParams({
                source: 'Greenhouse',
                board: s.j.board || posting.board,
                job: s.j.postingId || posting.id,
              }),
            { signal: AbortSignal.timeout(13000) },
          );
          const data = await r.json();
          if (!r.ok || !Array.isArray(data[0]?.questions)) throw Error();
          s.questions = data[0].questions
            .filter(
              (q) =>
                q.required &&
                !q.fields?.some((f) =>
                  ['first_name', 'last_name', 'email', 'phone', 'resume'].includes(f.name),
                ),
            )
            .map((q) => plain(q.label || 'Required field'));
          s.missing.push(...s.questions);
        } catch {
          s.note = 'Could not check the question list. Review the original form.';
          s.missing.push('unknown');
        }
      } else {
        s.note = 'Check the employer’s page for any additional questions.';
      }
      s.done = true;
      updateSession(s);
    }),
    4,
  );
}
function reports() {
  const all = state().jobs,
    report = state().search;
  el('main').innerHTML =
    title(
      'Reports',
      'Understand search results, coverage and questions to resolve.',
      act('export', 'Export CSV', 'Download'),
    ) +
    charts(all) +
    `<div class="stack"><section class="block pad stack"><div class="between"><h2>Latest search</h2>${findStart()}</div>
 ${
   report
     ? `<div class="three"><div class="scorebox"><small>Scanned</small><strong>${report.total}</strong></div><div class="scorebox"><small>New jobs</small><strong>${report.added}</strong></div><div class="scorebox"><small>Duration</small><strong>${human(report.time)}</strong></div></div>
 <p class="notes">${new Date(report.at).toLocaleString()} · ${report.found} matching titles · ${report.duplicates} duplicates · ${report.failed} failed boards ${report.stopped ? '· Search stopped' : ''}</p><div>${report.rows.map(boardRow).join('')}</div>`
     : '<p class="notes">Run a search to measure latency, duplicates and individual board failures.</p>'
 }</section>
 <section class="block pad stack"><h2>Questions to resolve</h2>${
   all
     .filter((j) => {
       const r = calculate(j);
       return r.hard.length || r.check.length || r.block;
     })
     .slice(0, 30)
     .map((j) => {
       const r = calculate(j);
       return `<button class="detailrow" data-act="detail" data-id="${j.id}">${logo(j, true)}<span class="flex"><b>${esc(j.company)} · ${esc(j.title)}</b><span class="meta" style="display:block">${esc([...r.hard, ...r.check, ...r.gaps.filter((g) => g.kind === 'required').map((g) => 'Verify ' + g.key)].join(' · '))}</span></span>${I('ChevronRight', 18)}</button>`;
     })
     .join('') || '<p class="notes">No unresolved requirements detected.</p>'
 }</section></div>`;
}
function exportReport() {
  const rows = [
    [
      'Company',
      'Role',
      'URL',
      'Source',
      'Location',
      'Arrangement',
      'Annual pay',
      'Fit %',
      'Original %',
      'Tailored or projected %',
      'Category',
      'Questions',
      'Unsupported terms',
      'Stage',
    ],
  ];
  for (const j of view === 'reports' ? state().jobs : filtered(listView())) {
    const r = calculate(j);
    rows.push([
      j.company,
      j.title,
      j.url,
      j.source,
      j.location,
      j.mode,
      salary(j),
      r.score,
      r.before,
      r.draft,
      groupNames[r.group],
      [...r.hard, ...r.check].join(' | '),
      r.gaps.map((g) => g.key).join(', '),
      stageName[j.stage] || 'New',
    ]);
  }
  download((sample ? 'Sample-' : '') + 'Roleboard-report.csv', '\ufeff' + exportCSV(rows), 'text/csv');
}

function privacy() {
  modal(
    'Privacy controls',
    `${msg('Résumé text, contact information, drafts and job descriptions stay in this browser. Nothing is submitted to employers.', 'ok', 'ShieldCheck')}
 ${check('storage', 'Remember my personal workspace on this device', persist)}
 <small>Only enable this on your computer. Browser storage is local and readable by anyone who can access this browser profile. Switching it off removes this app’s saved copy here.</small>
 ${runtime.sync ? check('sync', 'Sync job status and fit scores across devices', syncOn) : '<p class="notes">Cloud sync is unavailable in this session.</p>'}
 <small>Sync shares only a hashed posting ID, stage, fit score and timestamp with your private account. Existing synced records are retained if you pause sync. Draft approval is local to the reviewed copy.</small>
 <div class="line"></div><p class="notes">Employer searches send the selected board name to the provider. Search filters and scoring run locally. No cloud AI is required.</p>`,
    cancel + act('saveprivacy', 'Save settings', 'Check', 'btn primary'),
  );
}
dialog.addEventListener('close', () =>
  dialog.querySelector('[data-roleboard-approved]')?.removeAttribute('data-roleboard-approved'),
);
function workspace() {
  modal(
    'Choose workspace',
    `<p>Sample data stays separate from your personal jobs. The sample profile never scores a live posting.</p>
 ${act('real', 'Personal workspace', 'UserRound', 'btn primary') + act('sample', 'Sample workspace', 'Layers3', 'btn')}`,
  );
}
function help() {
  modal(
    'How Roleboard works',
    `<h3>Search your chosen sources</h3><p>Use Find jobs to select Greenhouse, Ashby or Lever employers. Board names come from a company’s careers URL. Imported jobs and earlier results stay in your workspace until archived. Confirm the job is still open before applying.</p>
 <h3>Check the evidence</h3><p>Add your résumé and verified experience in My profile. Open a role to check how the description was parsed and correct required or preferred terms.</p>
 <h3>Approve each draft</h3><p>Save the version you reviewed. In Applications, select several approved drafts to prepare local review forms together. Use the employer link to fill in any remaining information and submit yourself.</p>
 ${msg('The sample workspace uses fictional roles and a fictional candidate. Only the personal workspace can store real jobs.')}`,
    act('scoring', 'Scoring method', 'Calculator') + act('close', 'Done', '', 'btn primary'),
  );
}
function closeMenu() {
  document.body.classList.remove('menu');
  el('cover').hidden = true;
}
async function handle(action, id) {
  const j = job(id);
  switch (action) {
    case 'practice':
      dialog.close();
      pickInterview(j);
      home('practice');
      break;
    case 'stage':
      modal(
        'Application progress',
        jobName(j) +
          '<label>Current stage' +
          select(
            'newStage',
            [['', 'Select your current stage'], ...Object.entries(milestones)],
            j.stage,
            'Current stage',
          ) +
          '</label>' +
          msg('Only update the tracker after you reach this stage. No application or message is sent.'),
        cancel + act('setstage', 'Update tracker', 'Check', 'btn primary', j.id),
      );
      break;
    case 'setstage': {
      const stage = get('newStage');
      if (!stage) throw Error('Select a stage first.');
      j.approved = false;
      session = session.filter((s) => s.j.id !== id);
      await mark(j, stage);
      dialog.close();
      pickInterview(j);
      home('applications');
      break;
    }
    case 'begin':
      await beginPractice(false);
      break;
    case 'beginAI':
      await beginPractice(true);
      break;
    case 'answer':
      await respond();
      break;
    case 'skipquestion':
      askNext();
      break;
    case 'repeat':
      readPrompt();
      break;
    case 'listen':
      await listen();
      break;
    case 'end':
      finishPractice();
      break;
    case 'notes':
      download('Practice-notes.txt', practiceState.history.map((m) => m[0] + ' · ' + m[1]).join('\n\n'));
      break;
    case 'nav':
      dialog.close();
      closeMenu();
      home(id);
      break;
    case 'menu':
      document.body.classList.add('menu');
      el('cover').hidden = false;
      break;
    case 'workspace':
      workspace();
      break;
    case 'real':
      real();
      dialog.close();
      home();
      break;
    case 'sample':
      practiceState = null;
      sample = true;
      session = [];
      cache.clear();
      localStorage.removeItem('rb-start');
      dialog.close();
      home();
      break;
    case 'help':
      help();
      break;
    case 'scoring':
      scoring(id);
      break;
    case 'privacy':
      privacy();
      break;
    case 'saveprivacy':
      await setPersistence(!!checked('storage').length);
      syncOn = !!checked('sync').length && runtime.sync;
      localStorage.setItem('rb-sync', String(syncOn));
      dialog.close();
      chrome();
      if (view === 'applications') queueView();
      if (el('resume')) document.querySelector('[name=persist]').checked = persist;
      if (syncOn) await pull();
      if (view === 'applications') queueView();
      notify('Storage preferences updated.');
      break;
    case 'syncnow':
      await pull();
      render();
      notify('Synced progress updated.');
      break;
    case 'profile':
      home('profile');
      break;
    case 'saveprofile':
      await saveProfile();
      break;
    case 'import':
      importForm();
      break;
    case 'add':
      await addJob(id);
      break;
    case 'lookup':
      await lookup();
      break;
    case 'complete':
      importForm(j);
      break;
    case 'justlink':
      await saveLink();
      break;
    case 'close':
      if (searching) controller?.abort();
      else dialog.close();
      break;
    case 'find':
      searchDialog();
      break;
    case 'allboards':
      (dialog.open ? dialog : el('main'))
        .querySelectorAll('[name=source]')
        .forEach((e) => (e.checked = true));
      break;
    case 'run':
      await search();
      break;
    case 'stop':
      controller?.abort();
      break;
    case 'saveprefs':
      live.prefs = getPrefs();
      real();
      storeLocal();
      render();
      notify('Preferences updated.');
      break;
    case 'group':
      group = group === id ? '' : id;
      page = 0;
      view = 'matches';
      render();
      break;
    case 'skill':
      q = q === id ? '' : id;
      page = 0;
      view = 'matches';
      render();
      break;
    case 'demand':
    case 'gaps':
      showMissing = action === 'gaps';
      render();
      break;
    case 'filter':
      filters();
      break;
    case 'clear':
      dialog.close();
      cleanFilters();
      render();
      break;
    case 'applyfilters':
      group = get('category');
      source = get('provider');
      mode = get('work');
      hideConflicts = checked('conflicts').length > 0;
      page = 0;
      dialog.close();
      render();
      break;
    case 'prev':
    case 'next':
      page += action === 'next' ? 1 : -1;
      renderTable();
      $('.tablewrap').scrollIntoView({ block: 'start' });
      break;
    case 'detail':
      detail(j);
      break;
    case 'editreq':
      editReq(j);
      break;
    case 'savereq': {
      const old = calculate(j).rows,
        seen = new Set(),
        rows = [];
      for (const kind of ['required', 'preferred', 'mentioned']) {
        for (const k of get(kind)
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)) {
          if (k.length > 75 || rows.length >= 120) throw Error('Use up to 120 short criteria.');
          if (seen.has(k.toLowerCase())) continue;
          rows.push({ key: k, kind, quote: old.find((r) => r.key === k)?.quote || '' });
          seen.add(k.toLowerCase());
        }
      }
      if (!rows.length) throw Error('Provide at least one criterion.');
      j.req = rows;
      j.approved = false;
      if (j.draft) j.changed = true;
      if (j.stage === 'prepared') j.stage = 'review';
      cache.delete(j.id);
      storeLocal();
      render();
      detail(j);
      break;
    }
    case 'bookmark':
      if (j.stage === 'saved') {
        j.stage = null;
        if (syncOn && !sample) {
          await mark(j, 'archived');
          notify('Moved to the application archive.');
        }
      } else await mark(j, 'saved');
      storeLocal();
      if (dialog.open) dialog.close();
      render();
      break;
    case 'archive':
      j.approved = false;
      session = session.filter((s) => s.j.id !== id);
      await mark(j, 'archived');
      dialog.close();
      render();
      notify('Archived. Restore from Applications.');
      break;
    case 'draft':
      draft(j);
      break;
    case 'regenerate':
      el('draftText').value = tailor(j, profile());
      el('draftText').dispatchEvent(new Event('input'));
      break;
    case 'saveDraft':
    case 'approve': {
      const approving = action === 'approve';
      if (!get('draftText')) throw Error('Enter a résumé before saving.');
      if (approving && el('flag').dataset.block === 'yes')
        throw Error('Verify new skills in My profile or remove them from this draft.');
      if (approving && !checked('verified').length)
        throw Error('Review the draft and confirm its accuracy first.');
      j.draft = get('draftText');
      j.approved = approving;
      j.changed = false;
      session = session.filter((s) => s.j.id !== id);
      cache.delete(id);
      if (!Object.hasOwn(milestones, j.stage)) await mark(j, approving ? 'prepared' : 'review');
      else storeLocal();
      dialog.close();
      home('applications');
      notify(approving ? 'Approved on this device. No application was sent.' : 'Saved for review.');
      break;
    }
    case 'text':
      download(j.company.replace(/[^\w-]/g, '-') + '-resume.txt', get('draftText'));
      break;
    case 'print': {
      const lines = get('draftText').split('\n');
      el('print').innerHTML = '<strong>' + esc(lines.shift()) + '</strong>' + esc(lines.join('\n'));
      window.print();
      el('print').textContent = '';
      break;
    }
    case 'watch': {
      const jobs = checked('prepare')
        .map(job)
        .filter((j) => j?.approved && j.stage === 'prepared' && j.draft);
      if (sample || !jobs.length || jobs.length > 4)
        throw Error('Select one to four approved jobs on this device.');
      const { name, email, phone } = profile();
      const batch = {
        jobs: jobs.map(({ title, company, url }) => ({ title, company, url })),
        contact: { full: name, email, phone },
      };
      modal(
        'Watch in Chrome',
        `<div class="stack" data-roleboard-approved="${esc(JSON.stringify(batch))}">${jobs.map(jobName).join('')}</div>
        <p>Keep this dialog open. Click the Roleboard review extension in your desktop Chrome toolbar. Review each destination and confirm which contact fields to fill.</p>
        <p class="notes">Supports direct Greenhouse and Lever job links. Only use it where assisted filling is permitted. Employer pages may save what you enter. You handle documents, screening questions and submission.</p>
        <details><summary>Set up the optional extension</summary>Load the companion folder from the source package as an unpacked Chrome extension. If you prefer, use Prepare selected for a local checklist instead.</details>`,
        act('close', 'Close'),
      );
      break;
    }
    case 'prepare':
      await prepare();
      break;
    case 'applied':
      modal(
        'Update your tracker',
        jobName(j) +
          msg(
            'Use this only after you personally submitted on the employer’s site. This changes the tracker only.',
          ),
        cancel + act('confirmApplied', 'I submitted it myself', 'Check', 'btn primary', id),
      );
      break;
    case 'confirmApplied':
      j.approved = false;
      session = session.filter((s) => s.j.id !== id);
      await mark(j, 'applied');
      dialog.close();
      render();
      break;
    case 'copy': {
      const [key, n] = id.split('|');
      const item = job(key);
      if (!item.approved || item.stage !== 'prepared') throw Error('Recheck this draft.');
      await navigator.clipboard.writeText(
        [profile().name, profile().email, profile().phone, item.draft][n],
      );
      notify('Copied.');
      break;
    }
    case 'export':
      exportReport();
      break;
  }
}
document.addEventListener('click', async (e) => {
  const target = e.target.closest('[data-act]');
  if (!target) return;
  const { act: a, id = '' } = target.dataset;
  try {
    await handle(a, id);
  } catch (err) {
    if (!dialog.open && el('profileError')) el('profileError').textContent = err.message;
    else if (!dialog.open && el('findError')) el('findError').textContent = err.message;
    else error(err.message);
  }
});
el('cover').onclick = closeMenu;
dialog.addEventListener('cancel', (e) => {
  if (searching) {
    e.preventDefault();
    controller?.abort();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenu();
});
let practiceState = null,
  mic = null;
try {
  const saved = (await device('read')) || JSON.parse(localStorage.getItem('rb-v1'));
  if (saved?.profile && Array.isArray(saved.jobs)) {
    live = saved;
    persist = true;
  }
  sample = localStorage.getItem('rb-start') !== 'live';
} catch {
  notify('Local storage unavailable. Use this tab without saving.');
}
render();
fetch('/api/runtime')
  .then((r) => r.json())
  .then(async (val) => {
    runtime = val;
    syncOn = runtime.sync && localStorage.getItem('rb-sync') === 'true';
    if (syncOn) {
      await pull();
      if (!dialog.open && view === 'matches') render();
    }
  })
  .catch(() => notify('Cloud sync unavailable. Local tools still work.'));

async function lookup() {
  const p = parsePosting(get('url')),
    status = el('lookStatus');
  if (!p) throw Error('Enter a valid HTTPS posting link.');
  el('error').hidden = true;
  if (!p.id) {
    status.textContent = 'This host needs manual entry. Save the link or paste the job details below.';
    return;
  }
  const trigger = dialog.querySelector('[data-act=lookup]');
  trigger.disabled = true;
  status.textContent = 'Checking the public board for this posting…';
  try {
    const response = await fetch(
      '/api/board?' + new URLSearchParams({ source: p.source, board: p.board, job: p.id }),
      { signal: AbortSignal.timeout(16000) },
    );
    if (!response.ok) throw Error('Unavailable');
    const match = findPosting(p, await response.json());
    if (!match) throw Error('No longer listed');
    if (status !== el('lookStatus') || safeUrl(get('url')) !== p.url) return;
    for (const [field, value] of Object.entries({
      company: match.company,
      role: match.title,
      description: match.description,
      place: match.location,
      jobMode: match.mode,
      payMin: match.currency === 'USD' ? match.min : null,
      payMax: match.currency === 'USD' ? match.max : null,
    }))
      el(field).value = value || '';
    el('url').value = match.url;
    status.dataset.source = p.source;
    status.textContent = 'Found on ' + p.source + '. Check the role and company before adding.';
  } catch {
    status.textContent = 'Could not load this posting. Save just the link or paste the details.';
  } finally {
    trigger.disabled = false;
  }
}
async function saveLink() {
  const url = safeUrl(get('url'));
  if (!url) throw Error('Enter a valid HTTPS job URL.');
  const j = {
    id: uid(),
    url,
    company: get('company') || new URL(url).hostname,
    title: get('role') || 'Job details needed',
    location: 'Unlisted',
    mode: 'Unlisted',
    description: '',
    source: 'Manual',
    stage: 'saved',
    linkOnly: true,
  };
  if (live.jobs.some((other) => keyOf(other) === keyOf(j)))
    throw Error('That job is already in your workspace.');
  j.ref = await idFor(j);
  real();
  live.jobs.unshift(j);
  await mark(j, 'saved');
  dialog.close();
  home('saved');
  notify('Link saved. Add the description to get a score.');
}

function pickInterview(j) {
  stopVoice();
  practiceState?.model?.destroy?.();
  practiceState = {
    id: j.id,
    track: inferTrack(j.title),
    round: defaultRound(j.stage),
    history: [],
    active: false,
    index: 0,
    follow: false,
    complete: false,
  };
}
function stopVoice() {
  mic?.abort();
  mic = null;
  window.speechSynthesis?.cancel();
}
function answerCount(history) {
  const count = history.filter(([who]) => who === 'You').length;
  return count + ' ' + (count === 1 ? 'answer' : 'answers');
}
function practice() {
  const choices = state()
    .jobs.filter((j) => j.stage !== 'archived' && !j.linkOnly)
    .sort((a, b) => Number(!!b.stage) - Number(!!a.stage));
  const heading = title(
    'Interview prep',
    'Practice one question at a time, with feedback tailored to your stage.',
  );
  if (!choices.length) {
    el('main').innerHTML =
      heading +
      '<div class="block">' +
      blank(
        'Choose a role first',
        'Find a job or import a posting to build a practice session.',
        act('import', 'Import job', 'Plus', 'btn primary'),
        'AudioLines',
      ) +
      '</div>';
    return;
  }
  if (!practiceState || !choices.some((j) => j.id === practiceState.id)) pickInterview(choices[0]);
  const p = practiceState,
    j = job(p.id);
  const topic = topics[p.track],
    s = calculate(j);
  const focus = s.gaps.slice(0, 3).map((v) => v.key);
  const plan = {
    intro:
      'Choose one project that directly supports the role. Prepare a concise explanation of your contribution.',
    screen: 'Connect a short introduction to a specific job requirement. Practice a clear impact story.',
    technical:
      'Think out loud. State assumptions, compare approaches and propose a test for your solution.',
    final:
      'Explain a disagreement or trade-off using the situation, task, your action and the observed result.',
    offer:
      'Prepare questions about responsibilities, the written offer, timing and your decision criteria.',
  };
  const resources = topic.links
    .map(
      ([kind, name, url]) =>
        `<a href="${url}" class="study" target="_blank" rel="noopener noreferrer"><span class="avatar">${I(kind === 'Video' ? 'Play' : kind === 'Text' ? 'FileText' : 'BookOpen', 17)}</span><span class="flex"><small>${kind}</small><b>${esc(name)}</b></span>${I('Globe', 16)}</a>`,
    )
    .join('');
  const modes = Object.keys(topics).map((k) => [k, k]);
  const stateText = stageName[j.stage] || 'Considering';
  const config = `<div class="stack">
 <label>Job${select(
   'practiceJob',
   choices.map((k) => [k.id, k.company + ' · ' + k.title]),
   p.id,
   'Job for practice',
 )}</label>
 <div class="two"><label>Interview focus${select('practiceStage', Object.entries(rounds), p.round, 'Interview focus')}</label>
 <label>Role family${select('practiceTrack', modes, p.track, 'Role family')}</label></div>
 <div class="between"><small>Tracker · ${esc(stateText)}</small>${act('stage', 'Update stage', 'History', 'linkbtn', j.id)}</div>
 <div class="line"></div><h3>Practice plan</h3><p class="notes">${plan[p.round]}</p>
 ${focus.length && profile().resume ? `<div class="badges"><small>Evidence to check</small>${focus.map((x) => pill(x, 'gold')).join('')}</div>` : ''}
 <div class="actions">${act('begin', 'Start practice', 'Play', 'btn primary') + act('beginAI', 'Use local AI', 'Sparkles', 'btn')}</div>
 <small id="aiHint" role="status">Practice includes adaptive prompts and rule-based feedback. Local AI requires an available on-device language model or the optional desktop service. Your answers stay in this session.</small></div>`;
  const livePanel = `<div class="stack">
  <div class="between">${pill(rounds[p.round], 'violet')}<small>${p.complete ? 'Session finished' : 'Question ' + (p.index + 1) + ' of 3'}</small></div>
  ${jobName(j)}
  <div class="progressline"><i style="width:${p.complete ? 100 : ((p.index + 1) * 100) / 3}%"></i></div>
  ${p.history.length ? `<details ${p.complete ? 'open' : ''}><summary>Conversation · ${answerCount(p.history)}</summary>${p.history.map(([k, v]) => `<div class="chat"><b>${esc(k)}</b><p class="notes">${esc(v)}</p></div>`).join('')}</details>` : ''}
  ${
    p.complete
      ? `<div class="line"></div><h3>Practice recap</h3><p>${answerCount(p.history)} · ${p.skipped || 0} skipped. Review your feedback above and try a shorter, more specific example next time.</p>
   <div class="actions">${act('notes', 'Download notes', 'Download') + act('practice', 'New session', 'RotateCcw', 'btn primary', j.id)}</div>`
      : `<div class="question" aria-live="polite"><div class="between"><span class="subhead">${p.ai ? 'Local AI interviewer' : 'Guided interviewer'}${p.follow ? ' · Follow-up' : ''}</span>${symbol('repeat', 'Read question aloud', 'AudioLines')}</div>
   ${p.tip ? `<p class="notes">${esc(p.tip)}</p>` : ''}<h2>${esc(p.question)}</h2></div>
   <label>Your answer<textarea id="answer" rows="5" maxlength="3500" placeholder="Type your answer, or use on-device voice input."></textarea></label>
   <div class="between">${act('listen', 'Voice input', 'AudioLines')}${act('answer', 'Get feedback', 'Check', 'btn primary')}</div>
   <small role="status" id="voiceState">Voice features require browser support. Only local dictation is used.</small>
   <div class="between">${act('skipquestion', 'Skip question', '', 'linkbtn')}${act('end', 'End session', '', 'linkbtn')}</div>`
  }
 </div>`;
  el('main').innerHTML =
    heading +
    `<div class="practicegrid"><section class="block pad">${p.active || p.complete ? livePanel : config}</section>
 <section class="block pad stack"><h2>Study resources</h2><p class="notes">${esc(p.track)}</p>
 <div>${resources}</div><details ${p.complete ? 'open' : ''}><summary>Technical review note</summary><p class="notes">${topic.lesson}</p></details>
 <details><summary>Behavioral answer structure</summary><p class="notes">Describe the situation, your task, what you personally did and what changed. If you cannot substantiate a number, give an observable result instead.</p></details></section></div>`;
  if (el('practiceJob')) {
    el('practiceJob').onchange = (e) => {
      pickInterview(job(e.target.value));
      practice();
    };
    el('practiceTrack').onchange = (e) => {
      p.track = e.target.value;
      practice();
    };
    el('practiceStage').onchange = (e) => {
      p.round = e.target.value;
      practice();
    };
  }
}
async function beginPractice(ai) {
  const p = practiceState,
    j = job(p.id);
  if (ai) {
    const hint = el('aiHint');
    try {
      if (runtime.interview) p.server = true;
      else {
        if (!window.LanguageModel) throw Error('This browser does not provide an on-device model.');
        const available = await window.LanguageModel.availability();
        if (available === 'downloadable' && !p.downloadOK) {
          hint.textContent =
            'Your browser needs to download its on-device model. This can use several GB. ';
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'linkbtn';
          button.textContent = 'Download and start';
          button.onclick = () => {
            p.downloadOK = true;
            beginPractice(true);
          };
          hint.append(button);
          return;
        }
        if (!['available', 'downloadable', 'downloading'].includes(available))
          throw Error('No ready on-device model was detected.');
        hint.textContent = 'Starting the on-device model…';
        p.model = await window.LanguageModel.create({
          monitor(m) {
            m.addEventListener('downloadprogress', (e) => {
              hint.textContent = 'Loading the on-device model · ' + Math.round(e.loaded * 100) + '%';
            });
          },
        });
      }
    } catch (err) {
      hint.textContent =
        err.message +
        ' Choose Start practice for the built-in coach, or run the FastAPI version with Ollama.';
      return;
    }
  }
  if (p !== practiceState || view !== 'practice') return;
  p.ai = ai;
  p.active = true;
  p.index = 0;
  p.skipped = 0;
  p.follow = false;
  p.history = [];
  const r = calculate(j);
  p.questions = script(j, p.track, p.round, (r.gaps[0] || r.rows[0])?.key);
  p.question = p.questions[0];
  p.tip = '';
  practice();
}
function askNext() {
  const p = practiceState;
  if (!p?.active || p.busy) return;
  p.skipped++;
  p.history.push(['Skipped', p.question]);
  p.tip = '';
  nextPrompt(p);
}
function nextPrompt(p) {
  stopVoice();
  p.index++;
  p.follow = false;
  if (p.index >= p.questions.length) {
    finishPractice();
    return;
  }
  p.question = p.questions[p.index];
  practice();
}
function finishPractice() {
  stopVoice();
  const p = practiceState;
  p.model?.destroy?.();
  p.model = null;
  p.complete = true;
  p.active = false;
  p.busy = false;
  practice();
}
async function respond() {
  const p = practiceState;
  if (!p?.active || p.busy) return;
  const ans = get('answer');
  if (!ans) return notify('Enter an answer first.');
  stopVoice();
  p.busy = true;
  const btn = el('main').querySelector('[data-act=answer]');
  btn.disabled = true;
  el('answer').disabled = true;
  let [note, follow] = coach(ans, p.round, p.index);
  if (p.ai) {
    el('voiceState').textContent = 'Reviewing your answer locally…';
    try {
      const prompt = coachPrompt({
        role: job(p.id).title,
        round: p.round,
        question: p.question,
        answer: ans,
      });
      let output;
      if (p.server) {
        const r = await fetch('/api/interview', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ prompt }),
          signal: AbortSignal.timeout(35000),
        });
        if (!r.ok) throw Error('No response');
        output = (await r.json()).reply;
      } else output = await p.model.prompt(prompt, { signal: AbortSignal.timeout(30000) });
      const lines = output
        .split(/\n/)
        .map((x) => x.trim())
        .filter(Boolean);
      if (lines.length < 2) throw Error('Unexpected answer format');
      note = lines[0].slice(0, 750);
      follow = lines.at(-1).slice(0, 500);
    } catch {
      note = 'Local AI unavailable. Guided feedback · ' + note;
    }
  }
  if (!p.active || p !== practiceState || view !== 'practice') {
    p.busy = false;
    return;
  }
  p.history.push(['Interviewer', p.question], ['You', ans], ['Feedback', note]);
  p.tip = note;
  p.busy = false;
  if (!p.follow) {
    p.follow = true;
    p.question = follow;
    practice();
  } else nextPrompt(p);
}
function readPrompt() {
  stopVoice();
  const speech = window.speechSynthesis;
  const voice = speech?.getVoices().find((v) => v.localService && /^en/i.test(v.lang));
  if (!voice) return notify('No local English text-to-speech voice is available.');
  const line = new SpeechSynthesisUtterance(practiceState.question);
  line.voice = voice;
  speech.speak(line);
}
async function listen() {
  if (mic) {
    mic.stop();
    return;
  }
  const status = el('voiceState'),
    area = el('answer');
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech || !('processLocally' in Speech.prototype)) {
    status.textContent = 'On-device voice input unavailable. Please type your answer.';
    return;
  }
  try {
    if (
      Speech.available &&
      (await Speech.available({ langs: ['en-US'], processLocally: true })) !== 'available'
    ) {
      status.textContent = 'Install an English speech pack in your browser settings or type an answer.';
      return;
    }
    if (!area.isConnected) return;
    stopVoice();
    const rec = new Speech();
    rec.processLocally = true;
    rec.lang = 'en-US';
    rec.continuous = true;
    rec.interimResults = false;
    mic = rec;
    const b = el('main').querySelector('[data-act=listen]');
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++)
        if (e.results[i].isFinal)
          area.value = (area.value + ' ' + e.results[i][0].transcript).slice(0, 3500).trim();
    };
    rec.onerror = () => {
      status.textContent =
        'Local speech could not start. Type an answer or check your microphone permission.';
    };
    rec.onend = () => {
      if (mic === rec) mic = null;
      b.textContent = 'Voice input';
      if (status.textContent.startsWith('Listening'))
        status.textContent = 'Review your transcript before getting feedback.';
    };
    rec.start();
    b.textContent = 'Stop listening';
    status.textContent = 'Listening on this device…';
  } catch {
    mic = null;
    status.textContent = 'Local speech unavailable. Type an answer instead.';
  }
}
