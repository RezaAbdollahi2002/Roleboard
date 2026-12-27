// The runner accepts exact hosted application paths. Never open arbitrary URLs,
// query strings, trackers, or custom domains from a listing.
export function destination(input) {
  try {
    const u = new URL(input);
    if (u.protocol !== 'https:' || u.port || u.username || u.password) return null;
    const green = ['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(u.host);
    if (green && /^\/[a-zA-Z0-9_-]{1,65}\/jobs\/[0-9]{1,20}\/?$/.test(u.pathname))
      return u.origin + u.pathname.replace(/\/$/, '');
    const lever = u.host === 'jobs.lever.co';
    if (lever && /^\/[a-zA-Z0-9_-]{1,65}\/[a-f0-9-]{32,36}(\/apply)?\/?$/i.test(u.pathname))
      return u.origin + u.pathname.replace(/(\/apply)?\/?$/, '') + '/apply';
  } catch {}
  return null;
}

// Chrome serializes this function into the isolated world of the top frame.
// Keep it self-contained. There is no general action or keypress primitive.
// Only input elements with a unique matching visible label AND field name qualify.
export function fillContacts(url, values) {
  const samePage = () => location.origin + location.pathname.replace(/\/$/, '') === url;
  if (!samePage()) return { reason: 'Address changed. Check the destination yourself.', filled: [] };
  if (
    document.querySelector(
      'input[type=password],iframe[src*="challenge"],[role=dialog][aria-modal=true]',
    )
  )
    return { reason: 'Finish the sign-in or verification yourself.', filled: [] };
  const whitelist = [
    ['full', ['name', 'full_name', 'full-name'], /^(?:full name|your name)$/i, ['text']],
    ['first', ['first_name', 'first-name', 'firstName'], /^first name$/i, ['text']],
    ['last', ['last_name', 'last-name', 'lastName'], /^last name$/i, ['text']],
    ['email', ['email', 'email_address'], /^(?:email|email address|e-mail)$/i, ['email', 'text']],
    [
      'portfolio',
      ['portfolio', 'urls[Portfolio]', 'personal_website', 'website'],
      /^(?:portfolio|personal website|portfolio url|website)$/i,
      ['text', 'url'],
    ],
    [
      'city',
      ['city', 'location', 'current_location', 'location_name'],
      /^(?:city|current location|location|location \(city\))$/i,
      ['text'],
    ],
    [
      'resume',
      ['resume_text', 'resumeText', 'resume', 'resume-text'],
      /^(?:paste (?:your )?)?r[eé]sum[eé](?: text)?$/i,
      ['textarea'],
    ],
    ['phone', ['phone', 'phone_number'], /^(?:phone|phone number|mobile phone)$/i, ['tel', 'text']],
  ];
  const fields = Array.from(document.querySelectorAll('input,textarea'));
  const filled = [];
  for (const [key, names, label, types] of whitelist) {
    const v = values[key];
    if (!v || !samePage()) continue;
    const possible = fields.filter((el) => {
      if (!(names.includes(el.name) || names.includes(el.id)) || !types.includes(el.type)) return false;
      if (
        !el.isConnected ||
        el.disabled ||
        el.readOnly ||
        el.value.trim() ||
        el.closest('[inert],[hidden],[aria-hidden=true]')
      )
        return false;
      if (
        !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) ||
        !el.getClientRects().length
      )
        return false;
      const captions = Array.from(el.labels || [], (l) => l.innerText).concat(
        el.getAttribute('aria-label') || '',
      );
      const title = captions
        .map((s) =>
          s
            .replace(/\s+/g, ' ')
            .replace(/\s*[*:]\s*$/, '')
            .trim(),
        )
        .filter(Boolean);
      return (
        title.length > 0 &&
        title.every((t) => label.test(t)) &&
        (el.maxLength < 0 || v.length <= el.maxLength)
      );
    });
    if (possible.length !== 1) continue;
    const el = possible[0];
    if (!el.isConnected || !samePage()) break;
    Object.getOwnPropertyDescriptor(
      key === 'resume' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
      'value',
    ).set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    if (el.value === v) filled.push(key);
  }
  return {
    filled,
    reason: filled.length
      ? 'Verify each entry. Complete remaining fields yourself.'
      : 'No safe empty fields found. Continue manually.',
  };
}

export async function runBatch(tasks, run) {
  if (!tasks.length || tasks.length > 4 || tasks.some((t) => !t.url || destination(t.url) !== t.url))
    throw Error('Use one to four supported job URLs.');
  if (new Set(tasks.map((t) => t.url)).size !== tasks.length) throw Error('Remove duplicates.');
  return Promise.allSettled(tasks.map(async (t, i) => run(t, i)));
}
