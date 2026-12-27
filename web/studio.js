import { keepPractice, summarize, forgetStudy } from './study.js';
import { ai, findRoles, spokenResponse } from './intelligence.js';
import { rounds, defaultRound, topics, inferTrack, script, coach } from './interview.js';
import { createCamera, createVoice, micIcon, speechOptions, bindSpeech } from './voice.js';
import { portrait } from './portrait.js';
import { icon as I } from './icons.js';
import { download } from './imports.js';
const el = (id) => document.getElementById(id);
const plans = {
  intro: 'Connect one project to the job. Explain which decisions were yours.',
  screen: 'Practice a concise introduction, a project example and a clear explanation of the result.',
  technical: 'Think aloud, compare approaches and explain how you would test your solution.',
  final: 'Explain a disagreement or trade-off. Describe your action and the outcome.',
  offer: 'Practice questions about responsibilities, compensation and timing.',
};
export function createStudio({
  state,
  studyChat,
  calculate,
  stageName,
  esc,
  select,
  act,
  title,
  blank,
  pill,
  jobName,
}) {
  let job,
    track,
    round,
    query = '',
    live,
    abort,
    wantsVideo = true,
    videoId = 0,
    videoOn = false;
  const camera = createCamera(),
    voice = createVoice(ai);
  function pick(j) {
    job = j;
    round = defaultRound(j.stage);
    track = inferTrack(j.title);
    query = '';
  }
  function cancel() {
    abort?.abort();
    abort = null;
    voice.cancel();
  }
  function stopCamera() {
    videoId++;
    videoOn = false;
    camera.stop(el('selfVideo'));
    if (!el('cameraToggle')) return;
    el('cameraToggle').innerHTML = I('Eye', 17) + ' Camera on';
    el('selfVideo').hidden = true;
    el('videoOff').hidden = false;
    el('camName').textContent = 'You · Camera off';
  }
  function close() {
    cancel();
    stopCamera();
    live = null;
  }
  function reset() {
    forgetStudy();
    close();
    job = null;
    query = '';
    wantsVideo = true;
  }
  function pause() {
    voice.cancel();
    if (!live) return;
    stopCamera();
    if (!abort) {
      phase('ready');
      caption('Practice paused. Use Replay or Answer to continue.');
    }
  }
  function tiles() {
    return `<div class="meeting">
  <section class="personTile interviewer" id="interviewer" data-phase="ready">
  <div class="orbit"></div>${portrait()}
  <div class="tile-label">Ari · Interviewer</div><div class="indicator"><i></i><span id="activity">Ready</span></div></section>
  <section class="personTile self"><video id="selfVideo" autoplay muted playsinline hidden></video>
  <div id="videoOff">${I('UserRound', 44)}</div><div class="tile-label" id="camName">You · Camera off</div></section></div>`;
  }
  function phase(status) {
    if (!el('interviewer') || !live) return;
    el('interviewer').dataset.phase = status;
    el('activity').textContent = {
      ready: 'Ready',
      listening: 'Listening',
      speaking: 'Speaking',
      thinking: 'Thinking',
      ended: 'Complete',
    }[status];
    el('micBtn').disabled = status === 'thinking' || status === 'ended';
    el('micBtn').innerHTML = voice.busy() ? I('CircleStop', 18) + ' Finish answer' : micIcon + ' Answer';
    el('micBtn').classList.toggle('recording', voice.busy());
    el('replay').disabled = status === 'thinking' || !live.question;
    el('inRoomVoice').disabled = voice.busy() || status === 'thinking';
    el('inRoomVoiceOut').disabled = el('inRoomVoice').disabled;
  }
  function caption(text) {
    if (el('caption')) el('caption').textContent = text;
  }
  async function toggleVideo() {
    if (videoOn) {
      stopCamera();
      return;
    }
    const id = ++videoId;
    videoOn = true;
    el('cameraToggle').innerHTML = I('EyeOff', 17) + ' Camera off';
    el('camName').textContent = 'You · Opening camera';
    el('camError').textContent = '';
    try {
      if (!(await camera.start(el('selfVideo'), stopCamera)) || id !== videoId) return;
      el('videoOff').hidden = true;
      el('selfVideo').hidden = false;
      el('camName').textContent = 'You · Live preview';
    } catch (e) {
      if (id === videoId) {
        stopCamera();
        el('camError').textContent = e.message;
      }
    }
  }
  function resources() {
    return `<section class="block pad mt"><div class="between"><h3>Study resources</h3>${pill(track, 'violet')}</div>
   <div class="resources">${topics[track].links.map(([type, name, url]) => `<a href="${url}" class="study" target="_blank" rel="noopener noreferrer"><span class="avatar">${I(type === 'Book' ? 'BookOpen' : type === 'Video' ? 'Play' : 'FileText', 18)}</span><span class="flex"><small>${type}</small><b>${esc(name)}</b></span>${I('Globe', 16)}</a>`).join('')}</div>
   <details><summary>Technical study note</summary><p class="notes mt">${esc(topics[track].lesson)}</p></details></section>`;
  }
  function show() {
    close();
    const all = findRoles(state().jobs);
    const heading = title(
      'Interview prep',
      'Find a role and rehearse with a voice interviewer.',
      act('models', ai.state() ? 'Change model' : 'Connect AI', 'Sparkles', 'btn'),
    );
    if (!all.length) {
      el('main').innerHTML =
        heading +
        '<section class="block">' +
        blank(
          'Choose a role first',
          'Find a job or import a posting with a description to start practicing.',
          act('import', 'Import job', 'Plus', 'btn primary'),
          'AudioLines',
        ) +
        '</section>';
      return;
    }
    if (!all.includes(job)) pick(all[0]);
    el('main').innerHTML =
      heading +
      `<section class="block pad stack tight">
   <div class="between"><label for="jobQuery">Find a job</label><small id="matchCount" role="status"></small></div>
   <div class="two break"><div class="search role-search">${I('Search', 18)}<input type="search" autocomplete="off" id="jobQuery" placeholder="Search jobs, companies or locations" value="${esc(query)}"></div><div id="jobSelect"></div></div>
   </section><div id="setup"></div>`;
    el('jobQuery').oninput = (e) => {
      query = e.target.value;
      filter();
    };
    filter();
  }
  function filter() {
    const matches = findRoles(state().jobs, query);
    el('matchCount').textContent = matches.length + (matches.length === 1 ? ' job' : ' jobs');
    if (!matches.length) {
      el('jobSelect').innerHTML = '<p class="notes">No matches. Try a different title or company.</p>';
      el('setup').innerHTML =
        `<div class="actions mt"><button class="btn" id="clearJobs">Clear search</button>${act('import', 'Import a job', 'Plus', 'btn')}</div>`;
      el('clearJobs').onclick = () => {
        el('jobQuery').value = query = '';
        filter();
        el('jobQuery').focus();
      };
      return;
    }
    if (!matches.includes(job)) {
      const q = query;
      pick(matches[0]);
      query = q;
    }
    el('jobSelect').innerHTML = select(
      'practiceJob',
      matches.map((k) => [k.id, k.company + ' · ' + k.title]),
      job.id,
      'Job for practice',
    );
    el('practiceJob').onchange = (e) => {
      const q = query;
      pick(matches.find((j) => j.id === e.target.value));
      query = q;
      configure();
    };
    configure();
  }
  function configure() {
    const model = ai.state(),
      gaps = calculate(job)
        .gaps.slice(0, 3)
        .map((v) => v.key);
    el('setup').innerHTML = `<div class="mt studio-grid">
  <section class="block pad stack">
  <div class="between">${jobName(job)}${act('stage', 'Update stage', 'History', 'linkbtn', job.id)}</div>
  <div class="two break"><label>Interview focus${select('practiceStage', Object.entries(rounds), round, 'Interview focus')}</label>
   <label>Role family${select(
     'practiceTrack',
     Object.keys(topics).map((k) => [k, k]),
     track,
     'Role family',
   )}</label></div>
  <div class="stack tight"><div class="between"><h3>Practice plan</h3>${pill(stageName[job.stage] || 'Considering')}</div><p class="notes">${plans[round]}</p>
   ${gaps.length && state().profile.resume ? `<div class="badges"><small>Evidence to check</small>${gaps.map((x) => pill(x, 'gold')).join('')}</div>` : ''}</div>
  <div class="line"></div>
  ${speechOptions(ai, 'setupVoice')}
  <label class="check"><input type="checkbox" id="withVideo" ${wantsVideo ? 'checked' : ''}>Turn on my camera when I start</label>
  <label class="check"><input type="checkbox" id="recapOpt">Summarize after practice</label><small>Get a local summary of questions and answers. With a connected model, this also requests feedback using your interview transcript.</small>
  <small>Only you see the camera preview. Roleboard never records or sends video.</small>
  </section>
  <section class="block joinbox"><div class="personTile interviewer" data-phase="ready"><div class="orbit"></div>${portrait()}<div class="tile-label">Ari · Interviewer</div><div class="indicator"><i></i>Ready</div></div>
   <div class="pad stack"><div class="stack tight"><div class="between"><h2>Voice interview</h2>${pill('3 questions', 'violet')}</div>
   <p class="notes model-label">${model ? esc(model.label) : 'Guided practice · No AI connected'}</p>
   <small>${model ? 'Starting shares this role, description, interview focus, selected skill and spoken answer transcripts with your chosen model.' + (model.provider === 'router' ? ' Your account may be charged.' : '') : 'Use scripted questions and rule-based feedback, or connect your own model for an AI interview.'}</small></div>
   <button class="btn primary" id="join">${I('AudioLines', 19)}Start interview</button>
   </div></section></div>${resources()}`;
    el('practiceStage').onchange = (e) => {
      round = e.target.value;
      configure();
    };
    el('practiceTrack').onchange = (e) => {
      track = e.target.value;
      configure();
    };
    el('withVideo').onchange = (e) => {
      wantsVideo = e.target.checked;
    };
    bindSpeech('setupVoice');
    el('join').onclick = join;
  }
  function join() {
    const model = ai.state();
    const prompts = script(job, track, round, calculate(job).gaps[0]?.key);
    live = {
      model,
      prompts,
      recap: el('recapOpt').checked,
      index: 0,
      follow: false,
      history: [],
      question: '',
      context: {
        role: job.title,
        company: job.company,
        description: job.description?.slice(0, 4800),
        focus: rounds[round],
        track,
      },
    };
    el('main').innerHTML =
      `<div class="between mb">${jobName(job)}<button class="btn end-call" id="leave">${I('CircleStop', 17)}End interview</button></div>
  ${tiles()}<div role="status" class="error" id="camError"></div>
  <section class="block pad stack tight mt">
   <div class="between">${pill(rounds[round], 'violet')}<small id="count"></small></div>
   <p class="notes" id="advice"></p><h2 class="spoken-question" id="spoken" aria-live="polite"></h2>
   <p class="notes" id="caption" role="status"></p>
   <div class="row call-controls"><button class="btn primary" id="micBtn">${micIcon}Answer</button>
    <button class="btn" id="replay">${I('Play', 16)}Replay</button>
    <button class="btn" id="cameraToggle">${I('Eye', 17)} Camera on</button>
    <button class="btn" id="skip">Skip question</button></div>
   <div class="between"><small class="model-label">${esc(model?.label || 'Guided practice')} · Voice answers only</small>
    <button id="changeSpeech" class="linkbtn">Speech settings</button></div>
   <button class="btn small" role="switch" id="inRecap" aria-checked="${live.recap}">Summary ${model ? 'with my model' : 'on this device'} · <span id="recapMode">${live.recap ? 'On' : 'Off'}</span></button>
   <div id="inRoom" hidden>${speechOptions(ai, 'inRoomVoice')}</div>
   </section>`;
    bindSpeech('inRoomVoice', (type) => {
      if (type === 'output') {
        voice.cancel();
        phase('ready');
        caption('Use Replay to hear this question with the new voice.');
      } else caption('Press Answer to speak, then Finish answer.');
    });
    el('changeSpeech').onclick = () => (el('inRoom').hidden = !el('inRoom').hidden);
    el('cameraToggle').onclick = toggleVideo;
    el('inRecap').onchange = (e) => (live.recap = e.target.checked);
    el('leave').onclick = () => end();
    el('skip').onclick = () => {
      cancel();
      live.follow = false;
      live.index++;
      if (live.index >= 3) end();
      else ask(live.prompts[live.index]);
    };
    el('replay').onclick = () => say(live.question);
    el('micBtn').onclick = answer;
    window.scrollTo(0, 0);
    if (wantsVideo) toggleVideo();
    if (model)
      generate(
        'opener',
        { startingQuestion: prompts[0] },
        (text) => ask(text.slice(0, 420)),
        () => ask(prompts[0]),
      );
    else ask(prompts[0]);
  }
  function say(text) {
    voice.cancel();
    phase('ready');
    caption('Press Answer to speak, then Finish answer.');
    if (document.hidden || document.querySelector('dialog[open]')) {
      caption('Practice paused. Use Replay or Answer to continue.');
      return;
    }
    voice.speak(text, {
      loading: () => caption('Preparing audio…'),
      start: () => {
        phase('speaking');
        caption('Press Answer to speak, then Finish answer.');
      },
      end: () => phase('ready'),
      error: (m) => {
        phase('ready');
        el('inRoom').hidden = false;
        caption(m + ' Press Answer to speak.');
      },
    });
  }
  function ask(question, feedback = '') {
    live.question = question;
    live.history.push(['Ari', question]);
    el('spoken').textContent = question;
    el('count').textContent =
      'Question ' + (live.index + 1) + ' of 3' + (live.follow ? ' · Follow-up' : '');
    el('advice').textContent = feedback;
    say([feedback, question].filter(Boolean).join(' '));
  }
  async function generate(task, payload, success, fallback) {
    const ctrl = (abort = new AbortController());
    phase('thinking');
    caption('Ari is thinking…');
    try {
      const text = await ai.ask(task, { ...live.context, ...payload }, ctrl.signal);
      if (ctrl.signal.aborted) return;
      abort = null;
      success(text);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      abort = null;
      fallback();
      if (el('caption')) caption(e.message + ' Using a guided prompt for this turn.');
      else if (el('summaryNote')) el('summaryNote').textContent = e.message + ' Guided feedback shown.';
    }
  }
  function answer() {
    if (voice.busy()) {
      voice.finish();
      return;
    }
    voice.listen(el('inRoomVoice').value, {
      status: (m) => {
        phase(
          m.startsWith('Transcribing') ? 'thinking' : m.startsWith('Listening') ? 'listening' : 'ready',
        );
        caption(m);
        if (m.startsWith('Preparing') || m.startsWith('Opening'))
          el('micBtn').innerHTML = I('CircleStop', 18) + ' Cancel';
      },
      partial: (t) => {
        caption(t);
        el('caption').scrollTop = el('caption').scrollHeight;
      },
      done: respond,
      error: (m) => {
        phase('ready');
        caption(m);
        el('inRoom').hidden = false;
      },
    });
  }
  function respond(words) {
    const p = live,
      [hint, probe] = coach(words, round, p.index);
    p.history.push(['You', words]);
    const follow = !p.follow && p.index === 0;
    const next = follow ? probe : p.prompts[p.index + 1],
      finished = !next;
    const feedback = (note, question) => {
      if (note) p.history.push(['Feedback', note]);
      p.follow = follow;
      if (!follow) p.index++;
      if (finished) end(note);
      else ask(question || next, note);
    };
    const guided = () => feedback(hint, next);
    if (!p.model) {
      guided();
      return;
    }
    generate(
      'turn',
      {
        question: p.question,
        answer: words,
        followUp: follow,
        nextQuestion: next,
        final: finished,
        earlier: p.history.slice(-7, -2),
      },
      (output) => feedback(...spokenResponse(output, next, finished)),
      guided,
    );
  }
  function end(note = '') {
    const p = live;
    close();
    keepPractice(p);
    const answers = p.history.filter(([who]) => who === 'You').length;
    el('main').innerHTML =
      title(
        'Practice complete',
        esc(job.title + ' · ' + job.company),
        `<button class="btn primary" id="retry">Practice again</button>`,
      ) +
      `<section class="block pad stack"><div class="between"><h2>${answers} spoken answer${answers === 1 ? '' : 's'}</h2>
  <button class="btn" id="saveNotes">${I('Download', 16)}Save notes</button></div>
  <p class="notes" id="summaryNote" role="status">Camera and microphone off. This tab keeps your latest practice for study. Reload to clear it.</p>
  <div id="recap" aria-live="polite"></div><button class="btn soft" id="studyChat">${I('Sparkles', 17)}Ask chatbot for a study document</button>
  <details ${!p.recap ? 'open' : ''}><summary>Interview transcript</summary>${p.history.map(([who, t]) => `<div class="transcript"><b>${who}</b><p>${esc(t)}</p></div>`).join('') || '<p>No answers recorded. Try again when ready.</p>'}
  </details>
  ${p.model && answers ? '<button id="debrief" class="btn">Get a summary from my model</button>' : ''}
  </section>${resources()}`;
    el('retry').onclick = show;
    el('studyChat').onclick = () => {
      voice.cancel();
      studyChat();
    };
    const localSummary = summarize(p.history);
    if (p.recap) el('recap').textContent = localSummary;
    el('saveNotes').onclick = () =>
      download('Practice-notes.txt', p.history.map(([a, b]) => a + ' · ' + b).join('\n\n'));
    if (!p.recap && note && !document.hidden && !document.querySelector('dialog[open]'))
      voice.speak(note, { start() {}, end() {}, error() {} });
    if (el('debrief'))
      el('debrief').onclick = async () => {
        if (p.model.label !== ai.state()?.label) {
          el('summaryNote').textContent = 'Reconnect the same model before requesting a summary.';
          return;
        }
        const ctrl = (abort = new AbortController());
        el('debrief').disabled = true;
        el('recap').textContent = (p.recap ? localSummary + '\n\n' : '') + 'Preparing model feedback…';
        try {
          const t = await ai.ask('recap', { ...p.context, history: p.history }, ctrl.signal);
          if (ctrl.signal.aborted) return;
          p.history.push(['Summary', t]);
          el('recap').textContent = t;
          el('debrief').hidden = true;
          if (!document.hidden && !document.querySelector('dialog[open]'))
            voice.speak(t, { start() {}, end() {}, error() {} });
        } catch (e) {
          if (!ctrl.signal.aborted) {
            el('debrief').disabled = false;
            el('recap').textContent = localSummary + '\n\n' + e.message;
          }
        }
      };
    if (p.recap && el('debrief')) el('debrief').click();
  }
  return { show, pick, close, reset, pause, active: () => !!live };
}
