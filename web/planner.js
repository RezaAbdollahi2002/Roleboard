import { pool, tailoredMatch, filterIssues, nextRun, keyOf, requirements, levelOf } from './engine.js';
const el = (id) => document.getElementById(id),
  days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const format = (t, zone) =>
  new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: zone });
const deviceKey = 'rb-scheduler-device-v1';
export function createPlanner({
  groupNames,
  title,
  esc,
  act,
  select,
  check,
  input,
  checked,
  get,
  modal,
  dialog,
  searchEditor,
  getPrefs,
  live,
  notify,
  home,
  real,
  storeLocal,
  alert,
  uid,
  idFor,
  runtime,
}) {
  let entries = [],
    edit = '',
    status = '',
    loading = false;
  const btn = (action, label, id = '', cls = 'btn small') =>
    `<button class="${cls}" data-plan="${action}" data-key="${esc(id)}">${label}</button>`;
  let displayed = null;
  async function call(method = 'GET', payload, query = '') {
    let token = localStorage.getItem(deviceKey);
    if (!token && method === 'PUT') {
      token = Array.from(crypto.getRandomValues(new Uint8Array(32)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('');
      localStorage.setItem(deviceKey, token);
    }
    if (!token) return [];
    const res = await fetch('/api/cloud' + query, {
      method,
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-Roleboard-Device': token },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(95000),
    });
    if (!res.headers.get('content-type')?.includes('application/json'))
      throw Error('Use the hosted site for cloud scheduling.');
    const data = await res.json();
    if (!res.ok) throw Error(data.error || 'Unable to load schedules.');
    return data;
  }
  function card({ id, enabled, config: c, due, result: r, running }) {
    return `<article class="block pad stack">
   <div class="between"><div><h2>${esc(c.name)}</h2><p class="notes">${c.days.length === 7 ? 'Daily' : c.days.map((i) => days[i]).join(' · ')} at ${esc(c.time)} · ${esc(c.zone)}</p></div><span class="pill ${enabled ? 'mint' : 'gold'}">${running ? 'Running' : enabled ? 'Active' : 'Paused'}</span></div>
   <p class="notes">${esc([...c.prefs.tracks, c.prefs.keywords, ...c.prefs.levels].filter(Boolean).join(' · ') || 'All titles and levels')}<br>${esc(c.prefs.sources.join(' · '))}</p>
   <div class="two break"><div class="scorebox"><small>Next scheduled time</small><b>${enabled ? format(due, c.zone) : 'Paused'}</b></div><div class="scorebox"><small>Most recent search</small><b>${r.at ? format(r.at, c.zone) + ' · ' + r.count + ' matches' : 'No runs yet'}</b></div></div>
   ${r.at ? `<p class="notes">${r.scanned} listings checked${r.failures.length ? ' · Failed boards — ' + esc(r.failures.join(', ')) : ''}</p>` : ''}
   <div class="actions">${r.at ? btn('results', 'Review results', id, 'btn primary small') : ''}${btn('test', 'Run now', id)}${btn('edit', 'Edit', id)}${btn('toggle', enabled ? 'Pause' : 'Resume', id)}${btn('remove', 'Delete', id, 'btn small danger')}</div>
  </article>`;
  }
  function cards() {
    if (!el('scheduleRows')) return;
    el('scheduleRows').innerHTML =
      (status ? `<p class="notes" role="status">${esc(status)}</p>` : '') +
      (entries.map(card).join('') ||
        (!loading
          ? `<section class="block empty"><h2>Schedule your first search</h2><p>Choose days, time, experience level and job sources. Pause any search whenever you want.</p>${btn('new', 'Set up a search', '', 'btn primary')}</section>`
          : ''));
  }
  async function refresh(silent = false) {
    if (runtime().mode === 'desktop' || loading) return;
    loading = true;
    status = silent ? '' : 'Loading schedules…';
    if (!silent) cards();
    try {
      entries = await call();
      status = '';
      for (const row of entries)
        if (row.result.at) {
          const marker = 'rb-run-' + row.id;
          if (+localStorage.getItem(marker) !== row.result.at) {
            alert(
              'Search completed',
              row.config.name +
                ' · ' +
                row.result.count +
                ' matching jobs' +
                (row.result.failures.length ? ' · Some sources failed' : ''),
              'schedule',
            );
            localStorage.setItem(marker, String(row.result.at));
          }
        }
    } catch (e) {
      status = e.message;
    } finally {
      loading = false;
      cards();
    }
  }
  function show() {
    const desktop = runtime().mode === 'desktop';
    el('main').innerHTML =
      title(
        'Search schedule',
        'Run searches in the cloud, even when this device is off.',
        desktop ? '' : btn('new', 'New schedule', '', 'btn primary'),
      ) +
      (desktop
        ? '<div class="block pad"><a href="https://roleboard-job-desk.simonabdollahi.chatgpt.site" rel="noopener noreferrer" target="_blank">Manage cloud schedules on the hosted website</a></div>'
        : `<div class="between mb"><small>Searches run on the next cloud check, normally every 15 minutes. Delays are possible.</small>${btn('refresh', 'Refresh', '', 'linkbtn')}</div><div id="scheduleRows" class="stack"></div><p class="notes mt">Only this browser has the key to manage these schedules. Delete unwanted searches before clearing site data. Your résumé, application history and AI connections stay out of the scheduler.</p>`);
    refresh();
  }
  function editor(row) {
    edit = row?.id || '';
    const c = row?.config,
      p = c?.prefs || live.prefs,
      local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const zones = [...new Set([c?.zone || local, local, 'UTC', ...Intl.supportedValuesOf('timeZone')])];
    modal(
      c ? 'Edit schedule' : 'New schedule',
      `${input('Search name', 'scheduleName', c?.name || '', 'e.g. Junior data jobs', 'text', 'maxlength="65"')}
    <div class="two break">${input('Search time', 'when', c?.time || '', '', 'time')}<label>Time zone${select(
      'zone',
      zones.map((z) => [z, z]),
      c?.zone || local,
      'Time zone',
    )}</label></div>
    <div><h3 class="mb">Repeat on</h3><div class="choices">${days.map((d, i) => check('day', d, c?.days.includes(i), 'selectbox')).join('')}</div></div>
    <div class="line"></div>${searchEditor({ ...p, boards: { ...live.prefs.boards, ...p.boards } })}
    ${check('cloudOK', 'Save these search preferences and the latest public matches in the cloud. I can pause or delete this schedule here.', false)}`,
      act('close', 'Cancel') + btn('save', c ? 'Save changes' : 'Schedule search', '', 'btn primary'),
      true,
    );
  }

  async function results({ result: r, id, config }) {
    modal(
      'Scheduled matches',
      '<p id="scoreProgress" role="status">Loading public listings…</p>',
      act('close', 'Cancel'),
    );
    const node = el('scoreProgress');
    const active = () => dialog.open && node === el('scoreProgress');
    if (!r.jobs) {
      const batches = new Array(r.pages);
      const pending = await pool(
        Array.from({ length: r.pages }, (_, page) => async () => {
          if (active())
            batches[page] = await call(
              'GET',
              undefined,
              '?' + new URLSearchParams({ id, at: r.at, page }),
            );
        }),
        3,
      );
      if (!active()) return;
      const failure = pending.find((item) => item.error);
      if (failure) {
        node.textContent = 'Unable to load this set of results.';
        throw Error(failure.error);
      }
      const jobs = batches.flat();
      if (jobs.length !== r.count) throw Error('Some listings were unavailable. Refresh and try again.');
      r.jobs = jobs;
    }
    const matches = [];
    const score = (j, i) => {
      const scored = tailoredMatch(j, live.profile);
      const flags = filterIssues(j, config.prefs);
      const category =
        scored.score === null
          ? 'Unscored'
          : flags.check.length || flags.hard.length
            ? 'Review'
            : scored.group;
      return { j, i, category, score: scored.score };
    };
    for (let i = 0; i < r.jobs.length; i += 12) {
      if (!active()) return;
      node.textContent =
        'Scoring on this device · ' + Math.min(i + 12, r.jobs.length) + ' of ' + r.jobs.length;
      for (let n = i; n < Math.min(i + 12, r.jobs.length); n++) matches.push(score(r.jobs[n], n));
      if (i + 12 < r.jobs.length) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    if (!active()) return;
    displayed = { id, r };
    matches.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
    modal(
      'Scheduled matches',
      `<p>${r.count} matches from ${r.scanned} public jobs. ${r.jobs.length < r.count ? 'Older snapshot. Run again to load every match.' : ''} ${live.profile.resume ? 'Tailored and scored locally against your verified résumé.' : 'Save your résumé to score these results locally.'}</p><label>Match category${select('cloudFilter', [['', 'All categories'], ...Object.entries(groupNames)], '', 'Match category')}</label>
   ${matches.map(({ j, i, category, score }) => `<label data-category="${category}" class="detailrow"><input name="pickMatch" type="checkbox" value="${i}"><span class="flex"><b>${esc(j.title)}</b> <small>${score == null ? '' : score + '% · '}${groupNames[category]}</small><p>${esc(j.company)} · ${esc(j.location)} · ${levelOf(j)}</p><small>${esc([j.source, ...j.checks, j.excerpt ? 'Description excerpt · check full posting' : ''].filter(Boolean).join(' · '))}</small></span></label>`).join('') || '<p>Try more sources or different levels.</p>'}`,
      act('close', 'Close') + (r.jobs.length ? btn('import', 'Save selected', id, 'btn primary') : ''),
      true,
    );
    el('cloudFilter').onchange = (e) =>
      dialog.querySelectorAll('[data-category]').forEach((row) => {
        row.hidden = !!e.target.value && row.dataset.category !== e.target.value;
        if (row.hidden) row.querySelector('input').checked = false;
      });
  }
  async function handle(action, id) {
    const row = entries.find((x) => x.id === id);
    if (action === 'new' || action === 'edit') return editor(row);
    if (action === 'refresh') return refresh();
    if (action === 'results') return results(row);
    if (action === 'import') {
      if (!displayed || displayed.id !== id || displayed.r.at !== row?.result.at)
        throw Error('The results changed. Reopen this search to use the latest matches.');
      const chosen = checked('pickMatch');
      if (!chosen.length) throw Error('Choose a posting to save.');
      let count = 0;
      for (const i of chosen) {
        const { checks, ...j } = displayed.r.jobs[+i];
        const existing = live.jobs.find((k) => keyOf(k) === keyOf(j));
        if (existing) {
          if (!existing.stage) {
            existing.stage = 'saved';
            count++;
          }
          continue;
        }
        j.id = uid();
        j.ref = await idFor(j);
        j.req = requirements(j);
        j.stage = 'saved';
        live.jobs.push(j);
        count++;
      }
      dialog.close();
      real();
      storeLocal();
      home('saved');
      notify(count + ' saved. Previously tracked jobs kept their stages.');
      return;
    }
    if (action === 'remove') {
      modal(
        'Delete schedule?',
        `<p>Remove ${esc(row.config.name)} and its latest cloud results? Saved jobs on this device will remain.</p>`,
        act('close', 'Cancel') + btn('delete', 'Delete schedule', id, 'btn danger'),
      );
      return;
    }
    if (action === 'save') {
      const prefs = getPrefs();
      prefs.boards = Object.fromEntries(prefs.sources.map((k) => [k, prefs.boards[k]]));
      const config = {
        name: get('scheduleName'),
        time: get('when'),
        days: checked('day').map((s) => days.indexOf(s)),
        zone: get('zone'),
        prefs,
      };
      if (!config.name || !config.time || !config.days.length)
        throw Error('Choose a name, a time and at least one day.');
      if (!checked('cloudOK').length) throw Error('Confirm cloud storage for this schedule first.');
      nextRun(config);
      await call('PUT', {
        id: edit || uid(),
        enabled: entries.find((r) => r.id === edit)?.enabled ?? true,
        config,
      });
      dialog.close();
      notify('Schedule saved in the cloud.');
    } else if (action === 'toggle') await call('PUT', { id, enabled: !row.enabled, config: row.config });
    else if (action === 'test') {
      status = 'Running your search…';
      cards();
      await call('POST', { id });
    } else if (action === 'delete') {
      await call('DELETE', { id });
      localStorage.removeItem('rb-run-' + id);
      dialog.close();
    }
    await refresh();
  }
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-plan]');
    if (!t || t.disabled) return;
    t.disabled = true;
    try {
      await handle(t.dataset.plan, t.dataset.key);
    } catch (err) {
      if (dialog.open && el('error')) {
        el('error').hidden = false;
        el('error').textContent = err.message;
        el('error').scrollIntoView({ block: 'nearest' });
      } else {
        status = err.message;
        cards();
      }
    } finally {
      t.disabled = false;
    }
  });
  return { show, refresh };
}
