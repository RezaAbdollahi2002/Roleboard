import { device, saveFiles } from './storage.js';
import { icon as I } from './icons.js';
import { download } from './imports.js';
const el = (id) => document.getElementById(id);
const states = ['Want to read', 'Reading', 'Finished'];
export function catalogURL(name, author) {
  const u = new URL('https://openlibrary.org/search.json');
  if (name.trim()) u.searchParams.set('title', name.trim().slice(0, 140));
  if (author.trim()) u.searchParams.set('author', author.trim().slice(0, 110));
  if (!u.search) throw Error('Enter a title or author.');
  u.searchParams.set('fields', 'key,title,author_name,first_publish_year');
  u.searchParams.set('limit', '12');
  return u.href;
}
export function chunks(text) {
  return (
    text
      .replace(/\s+/g, ' ')
      .trim()
      .match(/.{1,170}(?:[.!?]\s+|\s+|$)|.{1,170}/gu) || []
  );
}
export function createBooks({ title, esc, act, modal, dialog, select, input, get, notify, uid }) {
  let books = [],
    results = [],
    serial = 0,
    lastSearch = 0,
    objectUrl,
    task,
    reading = false,
    bookId;
  const key = 'reading-list',
    load = () => device('read', undefined, key),
    save = () => device('save', books, key);
  const button = (op, label, id = '', cls = 'btn small') =>
    `<button data-book="${op}" data-ref="${esc(id)}" class="${cls}">${label}</button>`;
  function stop() {
    serial++;
    if (reading) globalThis.speechSynthesis?.cancel();
    reading = false;
    const audio = el('audioBook');
    audio?.pause();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    objectUrl = null;
    if (task) {
      task.destroy().catch(() => {});
      task = null;
    }
    bookId = null;
  }
  dialog.addEventListener('close', () => {
    if (bookId) stop();
  });
  async function show() {
    el('main').innerHTML =
      title(
        'Library',
        'Track your reading and listen to your own books on this device.',
        button('add', 'Add a book', '', 'btn primary'),
      ) +
      `<section class="block pad stack mb"><h2>Find a book</h2><form class="bookfind" id="findBooks">${input('Title', 'bookTitle', '', 'Book title') + input('Author', 'bookAuthor', '', 'Author name')}<button class="btn primary" id="lookBooks">${I('Search', 17)}Search books</button></form>
  <small>Only the search terms go to <a href="https://openlibrary.org" target="_blank" rel="noreferrer">Open Library</a>. Reading history, PDFs and audio stay in this browser.</small>
  <div id="resultsBooks" role="status"></div></section>
  <section class="block pad stack"><div class="between"><h2>My shelf</h2><small id="bookStats"></small></div>
  <div class="two break"><label>Reading status${select('bookFilter', [['', 'All books'], ...states.map((s) => [s, s])], '', 'Reading status')}</label><div id="bookGroups"></div></div><div class="shelf" id="shelf"></div></section>`;
    const form = el('findBooks');
    form.onsubmit = lookup;
    el('bookFilter').onchange = draw;
    try {
      books = (await load()) || [];
      if (el('findBooks') === form) draw();
    } catch {
      if (el('shelf')) el('shelf').textContent = 'Allow browser storage to keep books on this device.';
    }
  }
  function draw() {
    if (!el('shelf')) return;
    const groups = [...new Set(books.map((b) => b.category))].sort(),
      selected = el('bookGroup')?.value || '';
    el('bookStats').textContent =
      books.filter((b) => b.status === 'Finished').length + ' finished · ' + books.length + ' total';
    el('bookGroups').innerHTML =
      `<label>Category${select('bookGroup', [['', 'All categories'], ...groups.map((s) => [s, s])], selected, 'Category')}</label>`;
    el('bookGroup').onchange = draw;
    const matches = books.filter(
      (b) =>
        (!get('bookFilter') || b.status === get('bookFilter')) &&
        (!get('bookGroup') || b.category === get('bookGroup')),
    );
    el('shelf').innerHTML =
      matches
        .map(
          (
            b,
            i,
          ) => `<article class="shelf-item stack"><div class="row"><div class="spine tone${i % 4}">${I('BookOpen', 23)}</div><div class="flex"><h3>${esc(b.name)}</h3><p>${esc(b.author || 'Author unknown')}</p></div></div>
  <div class="badges"><span class="pill violet">${esc(b.category)}</span><span class="pill">${esc(b.status)}</span>${b.pdf ? `<small>PDF · p. ${b.page || 1}</small>` : ''}${b.audio ? '<small>Audio</small>' : ''}</div>
  <div class="actions">${b.pdf || b.audio ? button('open', 'Read & listen', b.id, 'btn small primary') : button('edit', 'Add PDF or audio', b.id)}${button('edit', 'Edit', b.id, 'linkbtn')}</div></article>`,
        )
        .join('') ||
      '<p class="notes">No books here yet. Find a title above or add a book manually.</p>';
  }
  async function lookup(e) {
    e.preventDefault();
    const out = el('resultsBooks'),
      btn = el('lookBooks');
    btn.disabled = true;
    try {
      const url = catalogURL(get('bookTitle'), get('bookAuthor'));
      if (Date.now() - lastSearch < 1100) {
        out.textContent = 'Please wait a second between searches.';
        return;
      }
      lastSearch = Date.now();
      out.textContent = 'Searching Open Library…';
      const res = await fetch(url, {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(12500),
      });
      if (!res.ok) throw Error();
      const data = await res.json();
      if (out !== el('resultsBooks')) return;
      results = (data.docs || [])
        .filter((d) => d.title)
        .map((d) => ({
          name: d.title,
          author: (d.author_name || []).join(', '),
          year: d.first_publish_year,
        }));
      out.innerHTML =
        results
          .map(
            (b, i) =>
              `<div class="detailrow"><div class="flex"><b>${esc(b.name)}</b><p>${esc([b.author, b.year].filter(Boolean).join(' · '))}</p></div>${button('pick', 'Add', i)}</div>`,
          )
          .join('') || 'No matches. Change your search or add the title manually.';
    } catch {
      out.innerHTML =
        'Search unavailable. Try another title or ' + button('add', 'add manually', '', 'linkbtn');
    } finally {
      btn.disabled = false;
    }
  }
  function edit(b = {}) {
    modal(
      b.id ? 'Edit book' : 'Add a book',
      `${input('Book title', 'nameBook', b.name || '') + input('Author', 'authorBook', b.author || '')}
  <div class="two break"><label>Category<input id="groupBook" list="categories" value="${esc(b.category || '')}" placeholder="e.g. Machine learning"><datalist id="categories">${[...new Set(books.map((x) => x.category))].map((c) => `<option value="${esc(c)}"></option>`).join('')}</datalist></label>
  <label>Reading status${select(
    'stateBook',
    states.map((s) => [s, s]),
    b.status || states[0],
    'Book status',
  )}</label></div>
  <label>Notes<textarea id="bookNotes" rows="3">${esc(b.notes || '')}</textarea></label>
  <label>${b.pdf ? 'Replace PDF' : 'Attach PDF'}<input id="pdfBook" type="file" accept=".pdf,application/pdf"></label>
  <label>${b.audio ? 'Replace audio' : 'Attach audiobook'}<input id="soundBook" type="file" accept="audio/*"></label>
  <small>Add files you have permission to use. Selectable text can be read aloud with an installed voice. Scans need their own audio. Files stay in this browser.</small>`,
      (b.id ? button('remove', 'Remove', b.id, 'btn danger') : '') +
        act('close', 'Cancel') +
        button('save', 'Save book', b.id || '', 'btn primary'),
    );
  }
  async function store(old) {
    const book = {
      ...old,
      id: old?.id || uid(),
      name: get('nameBook'),
      author: get('authorBook'),
      notes: get('bookNotes'),
      category: get('groupBook') || 'General',
      status: get('stateBook'),
    };
    if (!book.name) throw Error('Enter a title first.');
    const pdf = el('pdfBook').files[0],
      audio = el('soundBook').files[0];
    if (pdf) {
      if (!/\.pdf$/i.test(pdf.name) || !(await pdf.slice(0, 1024).text()).includes('%PDF-'))
        throw Error('Select a valid PDF.');
      book.pdf = pdf.name;
      book.page = 1;
      book.part = 0;
    }
    if (audio) {
      if (!audio.type.startsWith('audio/')) throw Error('Select an audio file.');
      book.audio = audio.name;
      book.position = 0;
    }
    const next = books.filter((x) => x.id !== book.id);
    next.unshift(book);
    await saveFiles([
      [key, next],
      ...(pdf ? [['pdf-' + book.id, pdf]] : []),
      ...(audio ? [['audio-' + book.id, audio]] : []),
    ]);
    books = next;
    dialog.close();
    draw();
    notify('Book saved on this device.');
  }
  async function open(b) {
    stop();
    const n = serial;
    bookId = b.id;
    modal(
      'Read & listen',
      `<h2>${esc(b.name)}</h2>${b.audio ? '<label>Audiobook<audio id="audioBook" controls preload="metadata"></audio></label>' : ''}
  ${
    b.pdf
      ? `<div class="between"><b id="bookPage"></b>${button('download', 'Download PDF', b.id, 'linkbtn')}</div>
  <div class="actions"><button class="btn small" id="prevPage">Previous</button><button class="btn small primary" id="readPage">Read aloud</button><button class="btn small" id="nextPage">Next</button><select id="bookRate" aria-label="Reading speed" style="width:100px">${[0.8, 1, 1.2, 1.5, 1.8].map((v) => `<option ${v === 1 ? 'selected' : ''} value="${v}">${v}×</option>`).join('')}</select></div>
  <p class="notes" id="speakBook" role="status">Opening PDF…</p><canvas aria-label="Current PDF page" id="bookCanvas" style="width:100%"></canvas><details><summary>Page text</summary><p id="bookText"></p></details>`
      : ''
  }`,
      act('close', 'Close'),
      true,
    );
    let phrases = [],
      epoch = 0;
    const synth = globalThis.speechSynthesis;
    const audio = el('audioBook');
    if (audio) {
      const file = await device('read', null, 'audio-' + b.id);
      if (n !== serial) return;
      audio.src = objectUrl = URL.createObjectURL(file);
      audio.onloadedmetadata = () => {
        if (b.position) audio.currentTime = b.position;
      };
      audio.ontimeupdate = () => {
        if (Math.abs((b.position || 0) - audio.currentTime) > 5) {
          b.position = audio.currentTime;
          save();
        }
      };
      audio.onplay = () => pause();
    }
    if (!b.pdf) return;
    const pdf = await import('./pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
    const file = await device('read', null, 'pdf-' + b.id);
    const buffer = await file.arrayBuffer();
    if (n !== serial) return;
    task = pdf.getDocument({
      data: buffer,
      isEvalSupported: false,
      useWorkerFetch: false,
      useSystemFonts: true,
      disableFontFace: true,
    });
    const doc = await task.promise;
    if (n !== serial) return;
    synth?.getVoices();
    function pause() {
      epoch++;
      if (reading) synth?.cancel();
      reading = false;
      if (el('readPage')) el('readPage').textContent = 'Read aloud';
    }
    function speak() {
      const phrase = phrases[b.part || 0];
      if (!phrase || n !== serial) return;
      const voice =
        synth?.getVoices().find((v) => v.localService && v.lang.startsWith('en')) ||
        synth?.getVoices().find((v) => v.localService);
      if (!voice) {
        el('speakBook').textContent =
          'Install a local speech voice or attach an audiobook. No book text is sent online.';
        pause();
        return;
      }
      audio?.pause();
      reading = true;
      const turn = epoch;
      el('readPage').textContent = 'Pause';
      el('speakBook').textContent = phrase;
      const line = new SpeechSynthesisUtterance(phrase);
      line.voice = voice;
      line.rate = +get('bookRate');
      line.onend = () => {
        if (turn !== epoch || n !== serial || !reading) return;
        b.part = (b.part || 0) + 1;
        save();
        if (b.part < phrases.length) speak();
        else if (b.page < doc.numPages) page(b.page + 1, true);
        else {
          pause();
          b.part = 0;
          save();
          el('speakBook').textContent = 'End of book.';
        }
      };
      line.onerror = () => {
        if (turn === epoch && n === serial) {
          pause();
          el('speakBook').textContent = 'Playback stopped. Try a local system voice.';
        }
      };
      synth.speak(line);
    }
    async function page(index, resume = false) {
      pause();
      for (const id of ['prevPage', 'nextPage', 'readPage']) el(id).disabled = true;
      try {
        b.page = index;
        b.part = resume || !phrases.length ? b.part || 0 : 0;
        const pdfPage = await doc.getPage(index);
        if (n !== serial) return;
        const viewport = pdfPage.getViewport({ scale: 1 });
        const v = pdfPage.getViewport({
          scale: Math.min(1250 / viewport.width, 1800 / viewport.height),
        });
        const canvas = el('bookCanvas');
        canvas.width = v.width;
        canvas.height = v.height;
        const [text] = await Promise.all([
          pdfPage.getTextContent(),
          pdfPage.render({ canvasContext: canvas.getContext('2d'), viewport: v }).promise,
        ]);
        if (n !== serial) return;
        const raw = text.items.map((x) => x.str).join(' ');
        phrases = chunks(raw);
        if (resume || b.part >= phrases.length) b.part = 0;
        el('bookText').textContent = raw;
        el('bookPage').textContent = 'Page ' + index + ' of ' + doc.numPages;
        el('speakBook').textContent = phrases.length
          ? 'Reads selectable text on this device.'
          : 'No selectable text on this page. Try the next page or attach audio.';
        el('prevPage').disabled = index < 2;
        el('nextPage').disabled = index >= doc.numPages;
        el('readPage').disabled = !phrases.length;
        pdfPage.cleanup();
        await save();
        if (resume && n === serial && phrases.length) speak();
      } catch {
        if (n === serial)
          el('speakBook').textContent = 'Unable to display this page. Try an unlocked PDF.';
      }
    }
    el('readPage').onclick = () => (reading ? pause() : speak());
    el('prevPage').onclick = () => page(b.page - 1);
    el('nextPage').onclick = () => page(b.page + 1);
    await page(b.page || 1);
  }
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-book]');
    if (!t) return;
    const { book: op, ref } = t.dataset,
      b = books.find((b) => b.id === ref);
    t.disabled = true;
    try {
      if (op === 'add') edit();
      if (op === 'pick') edit(results[ref]);
      if (op === 'edit') edit(b);
      if (op === 'save') await store(b);
      if (op === 'open') await open(b);
      if (op === 'download')
        download(b.pdf, await device('read', null, 'pdf-' + ref), 'application/pdf');
      if (op === 'remove')
        modal(
          'Remove book?',
          '<p>Delete this title, notes and its files from this device?</p>',
          act('close', 'Cancel') + button('delete', 'Delete book', ref, 'btn danger'),
        );
      if (op === 'delete') {
        const next = books.filter((x) => x.id !== ref);
        await saveFiles([
          [key, next],
          ['pdf-' + ref, null],
          ['audio-' + ref, null],
        ]);
        books = next;
        dialog.close();
        draw();
      }
    } catch (err) {
      if (dialog.open) {
        el('error').textContent =
          err.name === 'QuotaExceededError' ? 'Not enough storage. Choose smaller files.' : err.message;
        el('error').hidden = false;
      } else notify(err.message);
    } finally {
      t.disabled = false;
    }
  });
  return { show, stop };
}
