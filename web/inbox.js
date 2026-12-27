import { pool } from './engine.js';
const scope = 'https://www.googleapis.com/auth/gmail.metadata';
const el = (id) => document.getElementById(id);
const labels = {
  applied: 'Application received',
  screen: 'Recruiter screen',
  technical: 'Technical interview',
  final: 'Final interview',
  offer: 'Offer received',
  closed: 'Closed',
};
export function gmailReturn() {
  const fragment = new URLSearchParams(location.hash.slice(1)),
    state = fragment.get('state');
  if (!/^mail-[a-f0-9-]{36}$/.test(state)) return false;
  history.replaceState(null, '', '/');
  document.body.textContent = 'Return to the Roleboard tab that opened Gmail.';
  const channel = new BroadcastChannel(state);
  channel.onmessage = () => {
    channel.close();
    window.close();
  };
  channel.postMessage({
    state,
    token: fragment.get('access_token'),
    scope: fragment.get('scope'),
    life: fragment.get('expires_in'),
  });
  setTimeout(() => channel.close(), 12000);
  return true;
}
export function emailStage(subject) {
  const t = String(subject).toLowerCase();
  if (
    /no longer (?:considering|moving)|not (?:moving|selected|proceeding)|declin(ed|ing)|regret to|unsuccessful|rejection|position (?:has been )?(?:filled|closed)/.test(
      t,
    )
  )
    return 'closed';
  if (/job offer|offer letter|employment offer|offer of employment/.test(t)) return 'offer';
  if (/final (?:round|interview)|onsite interview/.test(t)) return 'final';
  if (
    /technical (?:screen|interview)|coding (?:challenge|assessment|interview)|take.home assessment/.test(
      t,
    )
  )
    return 'technical';
  if (/phone screen|recruiter (?:call|screen)|introductory call|screening call/.test(t)) return 'screen';
  if (
    /thank you for (?:your application|applying)|application (?:was |has been )?(?:received|submitted|confirmation)|received your application/.test(
      t,
    )
  )
    return 'applied';
  return '';
}
export function matchEmail(from, subject, jobs) {
  const clean = (s) =>
    ' ' +
    String(s)
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim() +
    ' ';
  const text = clean(from + ' ' + subject);
  const company = jobs.filter(
    (j) =>
      j.stage &&
      j.stage !== 'archived' &&
      j.company?.trim().length >= 2 &&
      text.includes(clean(j.company)),
  );
  const exact = company.filter((j) => text.includes(clean(j.title)));
  return (exact.length ? exact : company).length === 1 ? exact[0] || company[0] : null;
}
export function parseMail(raw) {
  const header = raw.split(/\r?\n\r?\n/, 1)[0].replace(/\r?\n[ \t]+/g, ' ');
  const one = (name) =>
    header
      .match(new RegExp('^' + name + ':\\s*(.*)$', 'im'))?.[1]
      ?.trim()
      .slice(0, 600) || '';
  return { from: one('From'), subject: one('Subject') };
}
export function inbox({
  title,
  act,
  esc,
  select,
  modal,
  dialog,
  stageName,
  mark,
  real,
  live,
  home,
  notify,
  storeLocal,
}) {
  let token = '',
    expires = 0,
    channel,
    seen = new Set(),
    scanning = false,
    interval,
    version = 0;
  const items = () => (live.alerts ??= []);
  function badge() {
    const target = el('bellCount'),
      n = items().filter((a) => !a.read).length;
    if (target) {
      target.textContent = n > 99 ? '99+' : String(n);
      target.hidden = !n;
      target.parentElement.setAttribute('aria-label', 'Notifications · ' + n + ' unread');
    }
  }
  function add(headline, detail, page = 'applications', proposal = null) {
    items().unshift({
      headline,
      detail,
      page,
      proposal,
      read: false,
      id: crypto.randomUUID(),
      at: Date.now(),
    });
    live.alerts = items().slice(0, 150);
    storeLocal();
    badge();
    if (el('alertList')) list();
  }
  function list() {
    el('alertList').innerHTML =
      items()
        .map(
          (
            a,
          ) => `<article class="detailrow mailrow"><span class="maildot ${a.read ? 'seen' : ''}"></span><div class="flex"><b>${esc(a.headline)}</b><p>${esc(a.detail)}</p><small>${new Date(a.at).toLocaleString()}</small></div>
    <div class="actions">${a.proposal ? `<button class="btn small primary" data-mail="review" data-ref="${a.id}">Review update</button><button class="btn small" data-mail="ignore" data-ref="${a.id}">Dismiss</button>` : act('nav', 'Open', 'ChevronRight', 'btn small', a.page)}</div></article>`,
        )
        .join('') ||
      '<p class="notes">No notifications yet. Your searches, draft approvals, preparation and email updates will appear here.</p>';
  }
  const connected = () => token && expires > Date.now();
  function show() {
    el('main').innerHTML =
      title(
        'Notifications',
        'Review job progress and email updates.',
        `<button class="btn" data-mail="read">Mark all read</button>`,
      ) +
      `<section class="block pad stack mb"><div class="between"><h2>Gmail updates</h2><span class="pill ${connected() ? 'mint' : ''}">${connected() ? 'Connected in this tab' : 'Disconnected'}</span></div>
  <p class="notes">Roleboard checks the sender and subject of the latest 25 inbox messages every 10 minutes while this tab is open and authorized. Only a matched job and proposed stage appear in your alerts. Review the change before updating your tracker.</p>
  <div class="actions">${connected() ? '<button class="btn primary" data-mail="scan">Check now</button><button class="btn" data-mail="disconnect">Disconnect</button>' : '<button class="btn primary" data-mail="connect">Connect Gmail</button>'}
  <label class="btn">Import email (.eml)<input hidden type="file" id="mailFile" accept=".eml,message/rfc822" multiple></label></div>
  <small>Save a job first. Vague subjects and ambiguous matches need manual review. No inbox text goes to an AI service.</small>
  <p class="notes" id="mailMessage" role="status"></p></section>
  <section class="block pad stack"><h2>Activity</h2><div id="alertList"></div></section>`;
    list();
    el('mailFile').onchange = async (e) => {
      const files = Array.from(e.target.files);
      let count = 0;
      for (const file of files.slice(0, 50)) {
        try {
          const text = await file.slice(0, 65536).text();
          const { from, subject } = parseMail(text);
          if (propose(from, subject)) count++;
        } catch {}
      }
      message(
        count +
          ' suggested updates from ' +
          Math.min(files.length, 50) +
          ' email files. Only matching subjects are used.',
      );
      e.target.value = '';
    };
  }
  function message(s) {
    if (el('mailMessage')) el('mailMessage').textContent = s;
    else notify(s);
  }
  function propose(from, subject) {
    const job = matchEmail(from, subject, live.jobs);
    if (!job || !subject) return false;
    const stage = emailStage(subject);
    if (!stage && !/application|interview|assessment|candidacy|recruiter|offer/i.test(subject))
      return false;
    if (
      stage === job.stage ||
      items().some((a) => a.proposal?.job === job.id && a.proposal.stage === stage)
    )
      return false;
    add(
      'Possible email update',
      job.company + ' · ' + job.title + ' — ' + (labels[stage] || 'Check the email for the stage'),
      'applications',
      { job: job.id, stage },
    );
    return true;
  }
  function disconnect() {
    token = '';
    expires = 0;
    version++;
    seen.clear();
    clearInterval(interval);
    channel?.close();
    channel = null;
  }
  async function scan() {
    if (scanning) return;
    if (!connected()) {
      disconnect();
      if (el('alertList')) show();
      message('Gmail authorization expired. Reconnect to check for updates.');
      return;
    }
    const stamp = version;
    const api = async (path) => {
      if (stamp !== version) throw Error();
      const r = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages' + path, {
        headers: { Authorization: 'Bearer ' + token },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(12000),
      });
      if (r.status === 401) disconnect();
      if (!r.ok) throw Error();
      return r.json();
    };
    scanning = true;
    try {
      const result = await api('?labelIds=INBOX&maxResults=25&fields=messages(id)');
      let count = 0,
        failed = 0;
      const ids = (result.messages || []).map((m) => m.id).filter((id) => !seen.has(id));
      await pool(
        ids.map((id) => async () => {
          try {
            const m = await api(
              '/' +
                encodeURIComponent(id) +
                '?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=payload(headers)',
            );
            if (version !== stamp) return;
            const header = (k) =>
              m.payload?.headers?.find((h) => h.name.toLowerCase() === k)?.value || '';
            if (propose(header('from'), header('subject'))) count++;
            seen.add(id);
          } catch {
            failed++;
          }
        }),
        3,
      );
      if (stamp === version && el('mailMessage'))
        message(
          count +
            ' new suggestions · ' +
            failed +
            ' messages unavailable · Checked ' +
            new Date().toLocaleTimeString(),
        );
    } catch {
      if (stamp === version)
        message('Unable to check Gmail. Verify Gmail API access or import an email.');
    } finally {
      scanning = false;
      if (stamp !== version && el('alertList')) {
        show();
        if (!connected()) message('Gmail disconnected.');
      }
    }
  }
  function connect() {
    modal(
      'Connect Gmail',
      `<p>Enter your own public Google OAuth web client ID here. It stays in this tab and is sent directly to Google. Never enter a client secret or password.</p>
  <label>Google web client ID<input id="googleClient" autocomplete="off" placeholder="…apps.googleusercontent.com"></label>
  <details><summary>Configure my Google web client</summary><div class="stack tight mt"><p>Enable Gmail API in your Google Cloud project. Configure OAuth consent for the Gmail metadata scope and add your account as a test user if required.</p><p>Register this exact authorized redirect URI on a Web application client.</p><code>${esc(location.origin)}/</code>
  <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener noreferrer">Google Cloud clients</a></div></details>
  <small>Google grants access to mailbox metadata. Roleboard requests sender and subject headers only, never message bodies, attachments, send or edit permissions. Disconnect clears the local token. Revoke access in Google to remove your grant.</small><p role="status" id="oauthHint"></p>`,
      act('close', 'Cancel') +
        '<button data-mail="authorize" class="btn primary">Continue to Google</button>',
    );
  }
  function authorize() {
    const client = el('googleClient').value.trim();
    if (!/^[a-z0-9-]{6,160}\.apps\.googleusercontent\.com$/i.test(client)) {
      el('oauthHint').textContent = 'Use a public web client ID ending in .apps.googleusercontent.com.';
      return;
    }
    disconnect();
    const state = 'mail-' + crypto.randomUUID();
    const u = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    u.search = new URLSearchParams({
      client_id: client,
      redirect_uri: location.origin + '/',
      response_type: 'token',
      scope,
      state,
      prompt: 'select_account',
      include_granted_scopes: 'false',
    });
    const bus = (channel = new BroadcastChannel(state));
    bus.onmessage = ({ data: d }) => {
      if (d?.state !== state || !dialog.open || channel !== bus) return;
      bus.postMessage('received');
      bus.close();
      channel = null;
      if (!d.token || !d.scope?.split(' ').includes(scope) || !(Number(d.life) > 10)) {
        el('oauthHint').textContent = 'Gmail access was not granted.';
        return;
      }
      token = d.token;
      expires = Date.now() + (Math.min(3600, +d.life) - 10) * 1000;
      dialog.close();
      show();
      scan();
      interval = setInterval(scan, 600000);
    };
    dialog.addEventListener(
      'close',
      () => {
        bus.close();
        if (channel === bus) channel = null;
      },
      { once: true },
    );
    window.open(u.href, '_blank', 'noopener,noreferrer');
    el('oauthHint').textContent =
      'Complete consent in the Google tab. If it did not open, allow pop-ups here.';
  }
  document.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-mail]');
    if (!button) return;
    const op = button.dataset.mail,
      a = items().find((x) => x.id === button.dataset.ref);
    if (op === 'connect') return connect();
    if (op === 'authorize') return authorize();
    if (op === 'scan') return scan();
    if (op === 'disconnect') {
      disconnect();
      show();
      return;
    }
    if (op === 'read') items().forEach((a) => (a.read = true));
    if (a?.proposal) {
      const j = live.jobs.find((j) => j.id === a.proposal.job);
      if (!j) return message('This job is no longer available.');
      if (op === 'review') {
        modal(
          'Review email update',
          `<h3>${esc(j.title)}</h3><p>${esc(j.company)} · Currently ${esc(stageName[j.stage])}</p><p>Check the original email before confirming. This only updates your tracker. Record an application as received only after you submitted it yourself.</p>
    <label>Confirmed stage${select('mailStage', [['', 'Choose stage'], ...Object.entries(labels)], a.proposal.stage, 'Confirmed stage')}</label>`,
          act('close', 'Cancel') +
            `<button class="btn primary" data-mail="confirm" data-ref="${a.id}">Confirm stage</button>`,
        );
        return;
      }
      if (op === 'confirm') {
        const v = el('mailStage').value;
        if (!v) return;
        j.approved = false;
        await mark(j, v);
        dialog.close();
        a.detail = j.company + ' · Confirmed ' + labels[v];
      }
      if (op === 'ignore') a.detail += ' · Dismissed';
      a.proposal = null;
      a.read = true;
    }
    storeLocal();
    badge();
    if (el('alertList')) list();
  });
  return {
    add,
    badge,
    show,
    disconnect,
    bell: () =>
      `<button class="iconbtn bell" data-act="nav" data-id="alerts" title="Notifications" aria-label="Notifications"><svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M18 9a6 6 0 0 0-12 0c0 6-2 6-2 8h16c0-2-2-2-2-8M10 21q2 1.6 4 0M12 2v1"/></svg><span id="bellCount" hidden></span></button>`,
  };
}
