import { icon as I } from './icons.js';
const key = 'rb-showcase-v1',
  extra = 'rb-components-v1',
  at = (id) => document.getElementById(id);
const fields = [
  ['headline', 'Headline', 'What should your headline say? Include your target role or specialty.'],
  ['intro', 'About me', 'What would you like a recruiter to know about you in two or three sentences?'],
  ['skills', 'Skills', 'Which skills can you demonstrate? Separate them with commas.'],
  [
    'work',
    'Selected work',
    'Tell me about one project, what you did and its outcome. Include numbers only if you verified them.',
  ],
  ['next', 'Looking for', 'What role, team or problem would you like to work on next?'],
];
export const pages = {
  matches: 'Job matches',
  saved: 'Saved jobs',
  schedule: 'Search schedule',
  resumes: 'Résumés',
  agents: 'Agent desk',
  applications: 'Applications',
  applied: 'Applied jobs',
  reports: 'Reports',
  alerts: 'Notifications',
  library: 'Library',
  learn: 'Learn AI',
  candidate: 'Candidate page',
  profile: 'My profile',
  sources: 'Job sources',
};
const lower = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/[.?!]+$/, '');
const kind = (s) =>
  /\bcheck ?list\b|\bto[ -]?do\b/.test(s)
    ? 'checklist'
    : /\bnotes?\b/.test(s)
      ? 'notes'
      : /\b(counter|tracker|goal)\b/.test(s)
        ? 'counter'
        : '';
const page = (s) =>
  Object.keys(pages).find((id) => s.includes(lower(pages[id]))) ||
  Object.keys(pages).find((id) => s === id);
const read = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k)) || fallback;
  } catch {
    return fallback;
  }
};
export function intent(raw) {
  const s = lower(raw);
  if (
    /\b(study|interview|practice|practiced)\b/.test(s) &&
    /\b(notes?|guide|document|pdf|sheet|handout|recap|summary|summarize)\b/.test(s)
  )
    return 'study';
  if (/candidate page|my (portfolio|showcase)|build my page|about me page/.test(s)) return 'candidate';
  if (
    /page feature|widget|add (?:a )?feature/.test(s) ||
    (kind(s) && /\b(add|build|create|make|put|insert)\b/.test(s))
  )
    return 'widget:' + raw;
  return '';
}
export function createBuilder({
  title,
  esc,
  act,
  select,
  live,
  chat,
  home,
  screen,
  uid,
  notify,
  personal,
  calculate,
  dialog,
  modal,
}) {
  let data, steps, index, mode;
  function start(entry) {
    mode = entry.split(':')[0];
    index = 0;
    if (mode === 'candidate') {
      data = { ...read(key, {}) };
      const field = entry.split(':')[1];
      steps = fields.filter(([id]) => !field || id === field);
    } else {
      const s = lower(entry.slice(7)),
        name = kind(s),
        target = page(s);
      data = { id: uid(), page: target || '', type: name, title: '', body: '', done: [], count: 0 };
      steps = [
        ...(!target
          ? [
              [
                'page',
                'Page',
                'Where should it appear? Say “here” for the current page, or choose ' +
                  Object.values(pages).join(', ') +
                  '.',
              ],
            ]
          : []),
        ...(!name
          ? [
              [
                'type',
                'Feature',
                'What would help you on this page? Choose a checklist, notes or a counter.',
              ],
            ]
          : []),
        ['title', 'Title', 'Give your feature a name.'],
        ['body', 'Content', ''],
      ];
    }
    return prompt();
  }
  function prompt() {
    if (index === steps.length)
      return (
        'Here’s the preview. Save it when it looks right, or say “back” to change the previous answer.\n\n' +
        (mode === 'candidate'
          ? fields
              .filter(([id]) => data[id])
              .map(([id, name]) => name + ' — ' + data[id])
              .join('\n\n')
          : pages[data.page] + ' · ' + data.type + '\n' + data.title + '\n' + data.body)
      );
    const [id, , q] = steps[index];
    if (mode === 'candidate')
      return (
        q +
        (data[id] ? '\nCurrent wording — ' + data[id] + '\nSay “keep” to retain it.' : '') +
        (id !== 'headline' ? ' Say “skip” to leave this section out.' : '')
      );
    return (
      q ||
      {
        checklist: 'List the tasks separated by commas.',
        notes: 'What should the note say? You can edit it on the page.',
        counter: 'What whole number is your goal?',
      }[data.type]
    );
  }
  function reply(text) {
    const s = lower(text);
    if (s === 'back') {
      index = Math.max(0, index - 1);
      return prompt();
    }
    if (index === steps.length) return prompt();
    const [id] = steps[index];
    let value = text.trim();
    if (mode === 'candidate') {
      if (s === 'keep') value = data[id] || '';
      if (s === 'skip') value = '';
      if (id === 'headline' && !value) return 'I need a headline to start. What should it say?';
    }
    if (id === 'page') {
      value = s === 'here' && Object.hasOwn(pages, screen()) ? screen() : page(s);
      if (!value) return 'Choose one of these pages. ' + Object.values(pages).join(', ');
    }
    if (id === 'type') {
      value = kind(s);
      if (!value) return 'I can make a checklist, notes or a counter. Which would you like?';
    }
    if (id === 'body' && data.type === 'counter' && (!/^\d{1,6}$/.test(value) || +value < 1))
      return 'Choose a goal from 1 to 999999.';
    if (id === 'body' && data.type === 'checklist' && !tasks(value).length)
      return 'Name at least one task.';
    if (['title', 'headline'].includes(id) && value.length > 140)
      return 'Please keep this to 140 characters or fewer.';
    data[id] = value;
    index++;
    return prompt();
  }
  const tasks = (s) =>
    s
      .split(/[,;\n]/)
      .map((t) => t.trim())
      .filter(Boolean);
  const ready = () => index === steps.length;
  function save() {
    if (!ready()) return;
    const widgets = read(extra, []);
    if (mode === 'candidate') localStorage.setItem(key, JSON.stringify(data));
    else localStorage.setItem(extra, JSON.stringify([...widgets, data]));
    return mode === 'candidate' ? 'candidate' : data.page;
  }
  function show() {
    const p = read(key, null),
      name = live.profile.name;
    const edit = (id, txt) =>
      `<button data-build="candidate${id ? ':' + id : ''}" class="${id ? 'linkbtn' : 'btn primary'}">${I(id ? 'Pencil' : 'Sparkles', 16)}${txt}</button>`;
    at('main').innerHTML =
      title(
        'Candidate page',
        'This page stays in this browser. Other visitors see their own workspace.',
        edit('', p ? 'Edit with chatbot' : 'Build with chatbot'),
      ) +
      (p
        ? `<section class="profile-hero stack mb"><div class="between"><div class="row"><span class="avatar">${I('UserRound', 20)}</span><b>${esc(name || 'My profile')}</b></div>${edit('headline', 'Edit headline')}</div><h1>${esc(p.headline)}</h1><p>${esc(p.intro)}</p>${edit('intro', p.intro ? 'Edit introduction' : 'Add introduction')}</section>
  <div class="topic-grid mb">${['work', 'skills', 'next']
    .map(
      (id) =>
        `<section class="block pad stack"><div class="between"><h2>${fields.find((f) => f[0] === id)[1]}</h2>${edit(id, p[id] ? 'Edit' : 'Add')}</div>${
          id === 'skills'
            ? '<div class="actions">' +
              tasks(p[id] || '')
                .map((s) => `<span class="pill violet">${esc(s)}</span>`)
                .join('') +
              '</div>'
            : `<p>${esc(p[id])}</p>`
        }</section>`,
    )
    .join(
      '',
    )}<section class="block pad stack"><h2>How I match a role</h2><label>Compare résumé evidence${select('candidateJob', [['', 'Choose a job'], ...live.jobs.filter((j) => !j.linkOnly && j.stage !== 'archived').map((j) => [j.id, j.title + ' · ' + j.company])], '', 'Compare résumé evidence')}</label><div id="fitPreview" class="stack tight">Select a posting to check which skills your résumé and verified facts support.</div></section></div><div class="actions">${act('nav', 'Update my name or profile', 'UserRound', 'btn', 'profile')}<button id="erasePage" class="linkbtn danger">Remove candidate page</button></div>`
        : `<section class="profile-hero stack"><span class="topic-icon">${I('BookUser', 24)}</span><h2>Show the work behind your skills</h2><p>Tell the chatbot about your goals, strengths and a project you can explain. Review your answers before saving. You can change a single section later.</p><div>${edit('', 'Start the conversation')}</div></section>`);
    at('main')
      .querySelectorAll('[data-build]')
      .forEach((b) => (b.onclick = () => chat(b.dataset.build)));
    if (!p) return;
    at('erasePage').onclick = () => {
      modal(
        'Remove candidate page?',
        'Your profile, jobs and résumé will be kept.',
        act('close', 'Cancel') + '<button class="btn danger" id="confirmPage">Remove page</button>',
      );
      at('confirmPage').onclick = () => {
        localStorage.removeItem(key);
        dialog.close();
        home('candidate');
      };
    };
    at('candidateJob').onchange = (e) => {
      const job = live.jobs.find((j) => j.id === e.target.value),
        r = job && calculate(job);
      at('fitPreview').innerHTML =
        r?.score == null
          ? 'A saved résumé and a job with identifiable skills are needed.'
          : `<h2>${r.score}% evidence coverage</h2><small>This measures support in your documents. It cannot predict hiring.</small>${r.rows.map((item) => `<div class="detailrow"><b>${esc(item.key)}</b><span>${item.hit ? 'Supported' : 'Check evidence'}</span></div>`).join('')}${act('detail', 'Review evidence', 'Search', 'btn small', job.id)}`;
    };
  }
  function mount(view) {
    if (!personal() || !Object.hasOwn(pages, view)) return;
    const widgets = read(extra, []).filter((w) => w.page === view);
    const main = at('main');
    main.querySelector('#extras')?.remove();
    if (!widgets.length) return;
    const region = document.createElement('section');
    region.id = 'extras';
    region.className = 'shelf mb';
    (main.querySelector('.heading') || main.firstElementChild)?.after(region);
    function persist(w, remove = false) {
      const all = read(extra, []);
      try {
        localStorage.setItem(
          extra,
          JSON.stringify(
            remove ? all.filter((x) => x.id !== w.id) : all.map((x) => (x.id === w.id ? w : x)),
          ),
        );
      } catch {
        notify('Unable to save on this device.');
        return false;
      }
      return true;
    }
    for (const w of widgets) {
      const box = document.createElement('article');
      box.className = 'block pad stack';
      region.append(box);
      box.innerHTML =
        `<div class="between"><h3>${esc(w.title)}</h3><button class="linkbtn danger" data-remove>Remove</button></div>` +
        (w.type === 'checklist'
          ? tasks(w.body)
              .map(
                (s, i) =>
                  `<label class="check"><input type="checkbox" data-check="${i}" ${w.done.includes(i) ? 'checked' : ''}>${esc(s)}</label>`,
              )
              .join('')
          : w.type === 'notes'
            ? `<textarea aria-label="${esc(w.title)}" rows="3" maxlength="5000">${esc(w.body)}</textarea>`
            : `<div class="between"><button class="btn small" data-incr="-1" aria-label="Decrease">−</button><b aria-live="polite"></b><button class="btn small" data-incr="1" aria-label="Increase">+</button></div><progress max="${Number(w.body)}" aria-label="Goal progress"></progress>`);
      box.querySelector('[data-remove]').onclick = () => {
        modal(
          'Remove this feature?',
          esc(w.title),
          act('close', 'Cancel') + '<button id="removeWidget" class="btn danger">Remove</button>',
        );
        at('removeWidget').onclick = () => {
          if (persist(w, true)) {
            dialog.close();
            mount(view);
          }
        };
      };
      box.querySelectorAll('[data-check]').forEach(
        (c) =>
          (c.onchange = () => {
            w.done = Array.from(box.querySelectorAll(':checked'), (n) => +n.dataset.check);
            persist(w);
          }),
      );
      const note = box.querySelector('textarea');
      if (note)
        note.oninput = () => {
          w.body = note.value;
          persist(w);
        };
      if (w.type === 'counter') {
        const draw = () => {
          box.querySelector('b').textContent = w.count + ' / ' + w.body;
          box.querySelector('progress').value = w.count;
        };
        box.querySelectorAll('[data-incr]').forEach(
          (b) =>
            (b.onclick = () => {
              w.count = Math.max(0, w.count + Number(b.dataset.incr));
              persist(w);
              draw();
            }),
        );
        draw();
      }
    }
  }
  return { show, mount, start, reply, ready, save, home };
}
