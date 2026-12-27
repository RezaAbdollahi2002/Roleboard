import { destination, fillContacts, runBatch } from './agent.js';
const el = (id) => document.getElementById(id);
const keys = ['full', 'first', 'last', 'email', 'phone'];
const source = Number(new URL(location.href).searchParams.get('source'));
let snapshot,
  stopped = false;
const cards = [];
async function readSelection() {
  const [tab] = await chrome.scripting.executeScript({
    target: { tabId: source },
    func: () =>
      document.querySelector('dialog[open] [data-roleboard-approved]')?.dataset.roleboardApproved,
  });
  if (!tab?.result)
    throw Error(
      'Open Applications, select approved drafts and choose Watch in Chrome before clicking the extension.',
    );
  return tab.result;
}
async function show() {
  snapshot = await readSelection();
  const { jobs, contact } = JSON.parse(snapshot);
  if (!Array.isArray(jobs) || !jobs.length || jobs.length > 4)
    throw Error('Select up to four approved jobs.');
  for (const item of jobs) {
    const url = destination(item.url);
    const row = document.createElement('article');
    const label = document.createElement('label');
    const chosen = document.createElement('input');
    chosen.type = 'checkbox';
    chosen.disabled = !url;
    const status = document.createElement('strong');
    status.setAttribute('role', 'status');
    label.append(chosen, ' ' + item.company + ' · ' + item.title);
    row.append(label, url || 'Unsupported link. Open this job manually.', status);
    el('jobs').append(row);
    cards.push({ url, status, chosen });
  }
  for (const k of keys) el(k).value = String(contact[k] || '').slice(0, el(k).maxLength);
  el('controls').hidden = false;
  el('hint').textContent = 'Choose each destination you authorize. Only the fields below can be filled.';
}
show().catch((err) => {
  el('hint').textContent = err.message + ' Keep the Roleboard review dialog open.';
});
el('stop').onclick = () => {
  stopped = true;
  el('result').textContent = 'Stopping pending work. Existing entries remain visible on employer pages.';
};
async function run(task, i, count, values) {
  const { status, url } = task;
  if (stopped) return;
  const columns = count > 1 ? 2 : 1,
    rows = Math.ceil(count / columns);
  const width = Math.floor(screen.availWidth / columns),
    height = Math.floor(screen.availHeight / rows);
  try {
    status.textContent = 'Opening posting…';
    const win = await chrome.windows.create({
      url,
      focused: false,
      type: 'normal',
      width,
      height,
      left: (screen.availLeft || 0) + width * (i % columns),
      top: (screen.availTop || 0) + height * Math.floor(i / columns),
    });
    const id = win.tabs?.[0]?.id || (await chrome.tabs.query({ windowId: win.id }))[0].id;
    status.textContent = 'Waiting for this employer page…';
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      if (stopped) {
        status.textContent = 'Stopped before filling.';
        return;
      }
      const tab = await chrome.tabs.get(id);
      if (tab.status === 'complete' && tab.url && tab.url !== 'about:blank') {
        const actual = new URL(tab.url);
        if (actual.origin + actual.pathname.replace(/\/$/, '') !== url) throw Error('Redirected');
        const [probe] = await chrome.scripting.executeScript({
          target: { tabId: id },
          func: () => Boolean(document.querySelector('input:not([type=hidden])')),
        });
        if (probe?.result && probe.documentId) {
          if ((await readSelection()) !== snapshot || stopped) throw Error('Selection expired');
          const [answer] = await chrome.scripting.executeScript({
            target: { tabId: id, documentIds: [probe.documentId] },
            func: fillContacts,
            args: [url, values],
          });
          const { filled, reason } = answer.result;
          status.textContent = (filled.length ? 'Filled ' + filled.join(', ') + '. ' : '') + reason;
          return;
        }
      }
      await new Promise((done) => setTimeout(done, 350));
    }
    status.textContent = 'Form not detected in time. Continue manually.';
  } catch {
    status.textContent = 'Stopped. Check the page, permissions and selection, then continue manually.';
  }
}
el('launch').onclick = async () => {
  const selected = cards.filter((c) => c.chosen.checked && c.url);
  const values = Object.fromEntries(keys.map((k) => [k, el(k).value.trim()]));
  const out = el('result');
  if (!selected.length || !Object.values(values).some(Boolean) || !el('email').checkValidity()) {
    out.textContent = 'Choose a supported job and at least one valid field.';
    return;
  }
  el('launch').disabled = true;
  const origins = [...new Set(selected.map((c) => new URL(c.url).origin + '/*'))];
  try {
    const granted = await chrome.permissions.request({ origins });
    if (!granted) throw Error('Host permission was declined. No jobs opened.');
    if ((await readSelection()) !== snapshot) throw Error('The selection changed. Open a fresh review.');
    el('stop').hidden = false;
    for (const field of document.querySelectorAll('input')) field.disabled = true;
    out.textContent = 'Watch the employer windows. You control all remaining steps.';
    await runBatch(selected, (t, i) => run(t, i, selected.length, values));
    out.textContent = 'Finished. Check the status of each job above. Only you submit.';
    el('stop').hidden = true;
  } catch (err) {
    out.textContent = err.message;
    el('launch').disabled = false;
  } finally {
    await chrome.permissions.remove({ origins }).catch(() => {});
  }
};
