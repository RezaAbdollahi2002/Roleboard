import { safeUrl } from './engine.js';
import { icon as I } from './icons.js';

const topics = [
  [
    'Network',
    'Self-attention',
    'In “the bank of the river,” what helps a model interpret bank? Each token forms a query. The query scores the keys of other visible tokens. Softmax turns those scores into weights for mixing their value vectors. Different heads can learn different relationships.',
    'Try replacing river with loan. Which words would you pay attention to now?',
    'The illustrated transformer',
    'https://jalammar.github.io/illustrated-transformer/',
  ],
  [
    'ChartSpline',
    'Training a network',
    'An optimizer adjusts weights using loss gradients. Too large a step can overshoot a minimum. Too small a step can slow training. Track training and validation loss separately.',
    'If training loss falls while validation loss rises, what would you check first?',
    'Dive into Deep Learning',
    'https://d2l.ai/',
  ],
  [
    'Database',
    'Retrieval for language models',
    'A retriever can find relevant passages before a model answers. A good test separates retrieval failures from generation failures. First inspect the passages. Then ask whether the answer is supported by them.',
    'Design a question whose answer is missing from the collection. How should the system respond?',
    'Hugging Face LLM course',
    'https://huggingface.co/learn/llm-course/',
  ],
  [
    'Scale',
    'Evaluating predictions',
    'Precision asks how many positive predictions were correct. Recall asks how many actual positives the model caught. Lowering a cutoff admits more predictions, which can catch missed cases and create false alarms.',
    'Play the threshold game. What happens to precision if every case is flagged?',
    'Machine Learning Crash Course',
    'https://developers.google.com/machine-learning/crash-course',
  ],
];
const questions = [
  [
    'A classifier predicts “no” on 100 cases, of which 98 are negative. Its accuracy is 98%. What is its recall for positives?',
    ['98%', '0%', '100%'],
    1,
    'It caught neither positive case. Recall is 0 divided by 2.',
  ],
  [
    'What do attention weights do in a transformer head?',
    ['Mix value vectors for each query', 'Set the optimizer step size', 'Compress the vocabulary'],
    0,
    'A query is compared to keys. The resulting weights determine how much each value contributes.',
  ],
  [
    'A model keeps improving on training data but gets worse on validation data. What might be happening?',
    ['Underfitting both sets', 'A guarantee of convergence', 'Overfitting'],
    2,
    'It may be learning details that do not generalize. Also check for distribution differences.',
  ],
  [
    'A model quotes a source that was never retrieved. What should you check?',
    [
      'Only the length of its reply',
      'Whether each claim has supporting evidence',
      'Whether it used a large vocabulary',
    ],
    1,
    'Verify retrieved context and source attribution separately. Fluent language alone is weak evidence.',
  ],
  [
    'Which step leaks information into model training?',
    [
      'Fitting a scaler on the full dataset before splitting',
      'Evaluating once on a held-out test set',
      'Fitting a scaler on training rows only',
    ],
    0,
    'Statistics learned from test rows can affect training. Fit preprocessing on the training split.',
  ],
  [
    'Which change can reduce the number of missed positives with a fixed set of predictions?',
    ['Raise the decision threshold', 'Rename the input columns', 'Lower the decision threshold'],
    2,
    'A lower cutoff flags at least as many cases, potentially increasing false positives too.',
  ],
];
export const cases = [
  [96, true],
  [89, true],
  [82, false],
  [76, true],
  [65, true],
  [57, false],
  [52, false],
  [44, true],
  [34, false],
  [25, false],
  [17, false],
  [9, false],
];
export function confusion(cutoff, miss = 3) {
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0;
  for (const [score, label] of cases)
    if (score >= cutoff) label ? tp++ : fp++;
    else label ? fn++ : tn++;
  return {
    tp,
    fp,
    tn,
    fn,
    cost: fp + miss * fn,
    precision: tp + fp ? Math.round((100 * tp) / (tp + fp)) : null,
    recall: Math.round((100 * tp) / (tp + fn)),
  };
}
const el = (id) => document.getElementById(id);
export function createLearning({ title, esc, act }) {
  let tab = 0,
    step = 0,
    points = 0,
    answer = null,
    cutoff = 50,
    miss = 4;
  function show() {
    el('main').innerHTML =
      title(
        'Learn AI',
        'Study a concept, test your intuition or catch up on the news.',
        act('nav', 'My library', 'BookOpen', 'btn', 'library'),
      ) +
      '<div class="actions mb">' +
      ['Lessons', 'Threshold game', 'Quick quiz', 'AI news']
        .map(
          (t, i) =>
            `<button class="btn ${i === tab ? 'primary' : ''}" aria-pressed="${i === tab}" data-learn="${i}">${t}</button>`,
        )
        .join('') +
      '</div><div id="lesson"></div>';
    document.querySelectorAll('[data-learn]').forEach(
      (btn) =>
        (btn.onclick = () => {
          tab = +btn.dataset.learn;
          display();
        }),
    );
    display();
  }
  function display() {
    document.querySelectorAll('[data-learn]').forEach((b) => {
      b.classList.toggle('primary', +b.dataset.learn === tab);
      b.setAttribute('aria-pressed', +b.dataset.learn === tab);
    });
    const out = el('lesson');
    if (!tab)
      out.innerHTML = `<div class="topic-grid">${topics.map(([icon, name, body, q, resource, url], i) => `<section class="block pad stack"><div class="between"><span class="topic-icon">${I(icon, 24)}</span><small>0${i + 1} / 04</small></div><h2>${name}</h2><p>${body}</p><div class="idea">${q}</div><a href="${url}" target="_blank" rel="noreferrer">${resource} ${I('ExternalLink', 15)}</a></section>`).join('')}</div>`;
    else if (tab === 1) game(out);
    else if (tab === 2) quiz(out);
    else news(out);
  }
  function game(out) {
    out.innerHTML = `<div class="workspace-grid"><section class="block stack pad"><h2>Catch defective parts</h2><p>Each part has a model score and a known outcome. Flag parts at or above your cutoff. Move the slider to find the lowest penalty.</p>
  <label>Cost of one missed defect<select id="miss"><option value="4">4 points</option><option value="1">1 point</option></select></label>
  <label>Decision threshold <b id="cutoffValue"></b><input type="range" min="0" max="100" id="cutoff" value="${cutoff}"></label>
  <div class="case-grid" id="cases"></div><small>Outlined parts are flagged. Each false alarm costs one point.</small>
  </section><section class="block stack pad" aria-live="polite" id="outcomes"></section></div>`;
    el('miss').value = miss;
    function play() {
      cutoff = +el('cutoff').value;
      miss = +el('miss').value;
      const r = confusion(cutoff, miss),
        best = Math.min(...Array.from({ length: 101 }, (_, i) => confusion(i, miss).cost));
      el('cutoffValue').textContent = cutoff + '%';
      el('cases').innerHTML = cases
        .map(
          ([s, d]) =>
            `<span class="part ${s >= cutoff ? 'flagged' : ''}"><b>${s}% ${s >= cutoff ? '✓' : ''}</b><small>${d ? 'Defect' : 'Good'}</small></span>`,
        )
        .join('');
      el('outcomes').innerHTML =
        `<span class="eyebrow">Your penalty</span><h1>${r.cost} points</h1><p>${r.fp} false alarms + ${r.fn} missed × ${miss}</p><div class="topic-grid matrix">${[
          ['Caught', r.tp],
          ['False alarms', r.fp],
          ['Missed', r.fn],
          ['Cleared correctly', r.tn],
        ]
          .map(([n, v]) => `<div><small>${n}</small><h2>${v}</h2></div>`)
          .join('')}</div>
   <div class="between"><b>Precision</b><span>${r.precision === null ? 'No positives predicted' : r.precision + '%'}</span></div><div class="between"><b>Recall</b><span>${r.recall}%</span></div><div class="idea">${r.cost === best ? 'Minimum penalty reached! Change the cost of a miss and try again.' : 'Aim for ' + best + ' points. Compare the cost of missed defects with false alarms.'}</div>`;
    }
    el('miss').onchange = el('cutoff').oninput = play;
    play();
  }
  function quiz(out) {
    const q = questions[step];
    out.innerHTML =
      `<section class="block pad stack quiz"><div class="between"><small>${q ? 'Question ' + (step + 1) + ' of ' + questions.length : 'Round complete'}</small><b>${points} correct</b></div><progress value="${step + Number(answer !== null)}" max="${questions.length}" aria-label="Quiz progress"></progress>` +
      (q
        ? `<h2>${q[0]}</h2>${q[1].map((s, i) => `<button data-answer="${i}" class="btn ${answer !== null && q[2] === i ? 'soft' : ''}" ${answer !== null ? 'disabled' : ''}>${String.fromCharCode(65 + i)} · ${s}${answer !== null && q[2] === i ? ' ✓' : ''}</button>`).join('')}
  ${answer !== null ? `<div class="idea" role="status"><b>${answer === q[2] ? 'Correct.' : 'Answer ' + String.fromCharCode(65 + q[2]) + '.'}</b> ${q[3]}</div><button id="nextQuiz" class="btn primary">${step === questions.length - 1 ? 'Show results' : 'Next question'}</button>` : ''}`
        : `<h2>${points} / ${questions.length}</h2><button id="nextQuiz" class="btn primary">Play again</button>`) +
      '</section>';
    out.querySelectorAll('[data-answer]').forEach(
      (b) =>
        (b.onclick = () => {
          if (answer !== null) return;
          answer = +b.dataset.answer;
          if (answer === q[2]) points++;
          quiz(out);
        }),
    );
    if (el('nextQuiz'))
      el('nextQuiz').onclick = () => {
        if (q) step++;
        else points = step = 0;
        answer = null;
        quiz(out);
      };
  }
  async function news(out) {
    out.innerHTML = `<section class="block pad stack"><div class="between"><h2>AI news</h2><button class="btn small" id="newsReload">Refresh</button></div><small>Recent links submitted to Hacker News, via Algolia. Check the original sources.</small><div class="actions"><a target="_blank" rel="noreferrer" href="https://huggingface.co/blog">Hugging Face</a><a target="_blank" rel="noreferrer" href="https://openai.com/news/">OpenAI News</a><a target="_blank" rel="noreferrer" href="https://research.google/blog/">Google Research</a></div><div id="stories" role="status">Loading stories…</div></section>`;
    el('newsReload').onclick = () => news(out);
    const node = el('stories');
    try {
      const res = await fetch(
        'https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&restrictSearchableAttributes=title&hitsPerPage=30',
        { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000) },
      );
      if (!res.ok) throw Error();
      const seen = new Set(),
        stories = (await res.json()).hits.filter((h) => {
          const url = safeUrl(h.url);
          if (!url || !h.title || seen.has(url)) return false;
          seen.add(url);
          return true;
        });
      node.innerHTML =
        stories
          .slice(0, 12)
          .map(
            (h) =>
              `<div class="detailrow"><div><small>${esc(new URL(h.url).hostname)} · ${esc(new Date(h.created_at).toLocaleDateString())}</small><h3><a href="${esc(safeUrl(h.url))}" target="_blank" rel="noreferrer">${esc(h.title)}</a></h3></div></div>`,
          )
          .join('') || 'No matching stories right now.';
    } catch {
      node.textContent = 'The feed is unavailable. Browse the publishers above or try refreshing.';
    }
  }
  return { show };
}
