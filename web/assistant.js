import { intent } from './builder.js';
import { downloadStudy, studyMessage, studyReady, forgetStudy } from './study.js';
import { ai, authorization, modelList, validModel } from './intelligence.js';
import { icon as I } from './icons.js';
import { createVoice, micIcon, speechOptions, bindSpeech, resetSpeech } from './voice.js';

// Kept in one place for both offline help and grounding connected answers.
export const guide = [
  [
    /schedule|recurring|weekly|daily/i,
    'Open Search schedule, choose New schedule, set your local time, days, filters and sources, then save. The cloud checks due searches about every 15 minutes. Return in this browser to review the results.',
  ],
  [
    /gmail|inbox|notification|bell/i,
    'Open the notification bell, then Connect Gmail. Enter your Google web client ID only in the connection dialog. Roleboard proposes changes based on matching subjects. Confirm each stage yourself.',
  ],
  [
    /library|audiobook|reading/i,
    'In Library, search by title or author, add a book and assign a category. Attach your own PDF or audio and choose Read & listen. Selectable text needs an installed voice.',
  ],
  [
    /learn ai|quiz|game|news/i,
    'Open Learn AI to try the threshold game, take a quiz, study short lessons or check AI news.',
  ],
  [/theme|appearance|dark mode/i, 'Open My profile and choose a theme under Appearance.'],
  [
    /candidate|widget|feature|checklist|counter/i,
    'Ask me to build your candidate page or add a checklist, notes or a counter to a page. You review each feature before saving it on this device.',
  ],

  [
    /connect|provider|model|openrouter|gpt|ollama|api key|cost|credit|bill|ai settings/i,
    'In AI settings, choose a cloud model through your own OpenRouter account, Browser AI on a supported device, or Ollama in the desktop app. One model serves this tab. Disconnect clears its connection. Paid usage goes to your own account.',
  ],
  [
    /\bmic|audio|voice|hear|speak|transcrib|dictat|sound|permission/i,
    'In Speech recognition, use on-device English if available. Browser speech may send audio to its provider. Whisper requires your own OpenRouter account and may cost extra. Allow microphone access in site permissions. Use Answer and Finish answer during interviews, or the microphone beside this chat.',
  ],
  [
    /interview|prepar.*round|practice|camera|avatar|video|resource|\bbook\b|\bari\b/i,
    'Open Interview prep, search your jobs by title or company, then select one. Check the focus and role family. You can disable video before starting or use Camera off. Choose Answer, speak, then Finish answer. Replay, skip or end anytime. Save notes at the end. Training links are below the setup.',
  ],
  [
    /scor|match|percent|coverage|gap|evidence|weight|rank|fit\b|criteria|review group/i,
    'Open a job and check Evidence by requirement. Required terms earn 2 points, others earn 1. Divide supported points by available points. Missing requirements or unclear preferences can trigger review. Use Edit criteria to correct mistakes. Fit measures evidence coverage and cannot predict hiring odds.',
  ],
  [
    /import|link|manual|url|paste/i,
    'Choose Import job, paste the HTTPS job link and click Look up job. Check the fields before saving. With unsupported links, paste the description yourself. A saved link alone needs job details before you can score or practice.',
  ],
  [
    /privacy|private|sync|storage|device|remember|my data|delete|forget|save my/i,
    'Privacy controls lets you save the personal workspace on this device or remove its saved copy. Optional sync sends a posting ID hash, stage and score. AI requests send the shown context to your selected model. Roleboard never uploads camera video.',
  ],
  [
    /résumé|resume|tailor|profile|draft|pdf|docx|experience/i,
    'In Résumés, load a résumé or paste text and verify your facts. Open a job and choose Tailor résumé. Review wording, unsupported terms and the preview score. Check the accuracy box before Approve draft. You can also download text or print a PDF.',
  ],
  [
    /apply|application|submit|track|stage|parallel|approval|employer form/i,
    'In Agent desk, check approved drafts and choose Prepare selected. Roleboard prepares separate local reviews together. Only you submit on employer sites. Use Update stage to record progress. That sets the suggested round in Interview prep.',
  ],
  [
    /report|export|chart|latency|timing|csv/i,
    'Reports shows coverage, open questions and board response times. Run a search for current results, open a flagged job to check it, or use Export CSV to save the report on this device.',
  ],
  [
    /find|search|\bboard|source|salary|hybrid|remote|lever|ashby|greenhouse|filter|location|job|company|companies/i,
    'In Find jobs, choose role families, titles and any pay, location or workplace preferences. Select seniority levels and pick Jobicy or enter board names for Greenhouse, Ashby or Lever. Choose Search boards. Check unknowns and conflicts in the results. Use Job sources to edit your preferences.',
  ],
  [
    /start|begin|sample|first|guide|workspace|hello|hi\b|help|how.*work/i,
    'Explore the sample jobs first. Choose My workspace for your own search. Start in My profile, add a résumé, then choose Find jobs or Import job. Open a match to inspect the score. You control draft approval and submission.',
  ],
];
export function lookupHelp(question) {
  return (
    guide.find(([p]) => p.test(question))?.[1] ||
    'I can help with finding jobs, importing a link, scoring, drafts, applications, interviews, privacy and AI settings. Try “How do I import a job?” or connect a model for more flexible questions.'
  );
}
export function createAssistant({ builder, esc, screen, runtime, onChange, inInterview }) {
  const panel = document.createElement('dialog');
  panel.id = 'aiPanel';
  panel.setAttribute('aria-labelledby', 'panelHeading');
  document.body.append(panel);
  const at = (id) => panel.querySelector('#' + id);
  const voice = createVoice(ai, 'chat');
  let abort,
    channel,
    history = [],
    read = false,
    returnTo,
    mode,
    chatPending = false;
  function cleanup() {
    voice.cancel();
    abort?.abort();
    channel?.close();
    channel = null;
    chatPending = false;
  }
  function clear() {
    history = [];
    read = false;
    cleanup();
  }
  panel.onclose = () => {
    cleanup();
    panel.replaceChildren();
    returnTo = null;
    mode = null;
  };
  function open(name, body, type) {
    cleanup();
    abort = new AbortController();
    mode = type;
    panel.innerHTML = `<div class="dialoghead row"><span class="assistant-logo">${I('Sparkles', 20)}</span><h2 id="panelHeading">${name}</h2>
  <button id="panelClose" class="iconbtn" aria-label="Close">${I('X', 20)}</button></div>
  <div class="dialogbody stack">${body}</div>`;
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
    at('panelClose').onclick = () => panel.close();
    return abort.signal;
  }
  function warning(t) {
    if (at('warning')) at('warning').textContent = t;
  }
  function changed() {
    resetSpeech();
    clear();
    onChange();
    if (returnTo && ai.state()) {
      const go = returnTo;
      returnTo = null;
      go();
    } else settings();
  }
  function settings(back = null) {
    returnTo = back;
    const model = ai.state();
    const signal = open(
      'AI settings',
      `<div class="connection">
   <div class="stack tight"><b class="model-label">${esc(model?.label || 'No model connected')}</b><small>${model ? 'Connected in this tab' : 'Each visitor connects their own model.'}</small></div>
   ${model ? '<button id="disconnect" class="btn small">Disconnect</button>' : ''}</div>
   <p class="notes">One model handles help, search suggestions, job explanations, résumé edits, reports and interviews. Scores use the same evidence rules for everyone.</p>
   <div class="method-picker">${[
     ['router', 'Cloud'],
     ['device', 'Browser AI'],
     ['ollama', 'Ollama'],
   ]
     .map(([p, n]) => `<button data-method="${p}">${n}</button>`)
     .join('')}</div>
   <div id="method" class="stack"></div><p id="warning" role="status" class="notes"></p>
   <small>Connections disappear on disconnect or reload. Your credentials are never synced. Disconnecting here does not revoke a key in your provider account.</small>
   ${back ? '<button class="btn" id="goBack">Go back</button>' : ''}`,
      'models',
    );
    if (model)
      at('disconnect').onclick = () => {
        ai.disconnect();
        changed();
      };
    if (back) at('goBack').onclick = back;
    const methods = panel.querySelectorAll('[data-method]');
    let index = 0,
      methodAbort;
    async function choose(kind) {
      const key = ++index;
      methodAbort?.abort();
      methodAbort = new AbortController();
      const methodSignal = AbortSignal.any([signal, methodAbort.signal]);
      channel?.close();
      channel = null;
      warning('');
      const current = () => !signal.aborted && index === key;
      for (const item of methods)
        item.setAttribute('aria-pressed', String(item.dataset.method === kind));
      const wrap = at('method');
      if (kind === 'device') {
        wrap.innerHTML = `<h3>On-device language model</h3><p class="notes">Use your browser’s built-in model. Connecting may download model files. Processing stays on this device.</p><button id="use" class="btn primary">Connect browser AI</button>`;
        if (!globalThis.LanguageModel) {
          at('use').disabled = true;
          warning(
            'This browser does not offer a built-in language model. Try Cloud or the desktop app.',
          );
          return;
        }
        at('use').onclick = async () => {
          at('use').disabled = true;
          warning('Preparing your browser model…');
          try {
            const session = await globalThis.LanguageModel.create({ signal });
            session.destroy();
            if (current()) {
              ai.set('device', 'browser');
              changed();
            }
          } catch {
            if (current()) {
              at('use').disabled = false;
              warning('Unable to load the device model. Check browser support and disk space.');
            }
          }
        };
      } else if (kind === 'ollama') {
        wrap.innerHTML = `<h3>Local Ollama</h3><p class="notes">Run the Roleboard desktop server on the computer running Ollama. Choose an installed local model there. No cloud account is required.</p>
    <a href="https://github.com/RezaAbdollahi2002/Roleboard#your-ai-connection" target="_blank" rel="noopener noreferrer">Desktop setup instructions</a>`;
        if (runtime().mode !== 'desktop') {
          warning(
            'Open the desktop version to use Ollama. This public site cannot reach your local server.',
          );
          return;
        }
        try {
          const response = await fetch('/api/local-models', { signal, cache: 'no-store' });
          if (!response.ok) throw Error();
          const { models } = await response.json();
          if (!current()) return;
          if (!models.length) {
            warning('No installed local models found. Start Ollama and install a local model.');
            return;
          }
          wrap.insertAdjacentHTML(
            'beforeend',
            `<label>Installed model<select id="localModel">${models.map((s) => `<option>${esc(s)}</option>`).join('')}</select></label><button id="use" class="btn primary">Connect Ollama</button>`,
          );
          at('use').onclick = () => {
            ai.set('ollama', at('localModel').value);
            changed();
          };
        } catch {
          if (current()) warning('Start Ollama on this computer, then choose Ollama again.');
        }
      } else {
        const connected = model?.provider === 'router';
        wrap.innerHTML = `<div class="stack tight"><h3>OpenRouter</h3><p class="notes">Select a model from OpenAI, Anthropic, Google or another provider. Authorize your own OpenRouter account. Charges use your credits. Keep this tab open.</p></div>
    <label>Provider and model<input id="modelName" type="search" list="models" autocomplete="off" placeholder="Search models or enter provider/model" value="${connected ? esc(model.name) : ''}"><datalist id="models"></datalist></label>
    <small id="catalog">Loading public model list…</small>
    <button id="use" class="btn primary" disabled>${connected ? 'Use this model' : 'Connect with OpenRouter'}</button>
    <small>Review pricing and privacy with your provider before approving. Authorization requests a one-day key.</small>`;
        modelList(AbortSignal.any([signal, AbortSignal.timeout(12000)]))
          .then((items) => {
            if (!current()) return;
            at('models').innerHTML = items
              .map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`)
              .join('');
            at('catalog').textContent = items.length
              ? items.length + ' models available. Type to narrow the list.'
              : 'Enter an exact model ID.';
          })
          .catch(() => {
            if (current())
              at('catalog').textContent =
                'Could not load the catalog. Enter an exact model ID from OpenRouter.';
          });
        let auth;
        async function prepare() {
          try {
            if (!connected) auth = await authorization(location.origin);
            if (current()) at('use').disabled = false;
          } catch {
            if (current()) warning('Open the secure HTTPS website or localhost to authorize.');
          }
        }
        await prepare();
        if (!current()) return;
        at('use').onclick = () => {
          const name = at('modelName').value.trim();
          if (!validModel(name)) {
            warning('Choose a model ID in provider/model format.');
            return;
          }
          if (connected) {
            ai.changeRouterModel(name);
            changed();
            return;
          }
          if (!globalThis.BroadcastChannel) {
            warning('This browser does not support secure tab connections.');
            return;
          }
          channel?.close();
          const attempt = auth;
          const bus = (channel = new BroadcastChannel('rb-auth-' + attempt.state));
          bus.onmessage = async ({ data }) => {
            if (!data || data.state !== attempt.state || !data.code || !current()) return;
            bus.postMessage('received');
            bus.close();
            at('use').disabled = true;
            warning('Finishing connection…');
            try {
              await ai.connectRouter(name, attempt, data, methodSignal);
              if (current()) changed();
            } catch (e) {
              if (current()) {
                warning(e.message);
                await prepare();
              }
            }
          };
          window.open(attempt.url, '_blank', 'noopener,noreferrer');
          warning('Approve in the new tab. If it did not open, allow pop-ups here and try again.');
        };
      }
    }
    methods.forEach((item) => (item.onclick = () => choose(item.dataset.method)));
    choose(model?.provider || 'router');
  }
  function badge() {
    return `<div class="between"><span class="model-label">${esc(ai.state()?.label || 'Built-in help · No AI connected')}</span><button class="linkbtn" id="toModel">AI settings</button></div>`;
  }
  function chat(entry = null) {
    const study = entry === 'study',
      building = typeof entry === 'string' && !study;
    const local = study || building;
    const first = study
      ? studyMessage()
      : building
        ? builder.start(entry)
        : 'I can walk you through Roleboard. What would you like to do?';
    const conversation = local ? [] : history;

    const connected = !!ai.state();
    const signal = open(
      study ? 'Interview study guide' : building ? 'Build with Roleboard' : 'Ask Roleboard',
      `${local ? '<small>Guided setup · Your answers stay out of model chat.</small>' : badge()}
   <div class="thread" id="messages" role="log" aria-label="Chat history" aria-live="polite"></div>
   <div class="choices" id="suggestions">${['Build my candidate page', 'Add a page feature', 'Interview study guide', 'How do I find jobs?', 'Explain the scores', 'Practice an interview', 'Connect my model'].map((x) => `<button class="btn small">${x}</button>`).join('')}</div>
   ${building ? '<button id="commitBuild" hidden class="btn primary">' + (entry.startsWith('candidate') ? 'Save candidate page' : 'Add feature') + '</button>' : ''}
   ${study && studyReady() ? '<div class="actions"><button id="studyFile" class="btn primary">Download study guide</button><button id="clearStudy" class="linkbtn">Forget practice</button></div>' : ''}
   <form id="chatForm" ${study ? 'hidden' : ''} class="composer"><input id="askText" type="text" autocomplete="off" maxlength="1200" aria-label="Ask about Roleboard" placeholder="${building ? 'Your answer…' : 'Ask about Roleboard…'}">
   <button id="chatMic" class="btn" type="button" aria-label="Speak a question">${micIcon}</button>
   <button class="btn primary" id="send" aria-label="Send question">${I('SendHorizontal', 18)}</button></form>
   <small id="chatStatus" role="status"></small>
   <div class="between"><label class="check"><input type="checkbox" id="readBack" ${read ? 'checked' : ''}>Read replies aloud</label><button id="forget" class="linkbtn">${local ? 'Back to chat' : 'Clear chat'}</button></div>
   ${speechOptions(ai, 'chatVoice')}
   <small>${local ? 'Voice uses your selected speech services. Use typing to keep your replies on this device.' : connected ? 'Your model receives the current page name and recent messages in this chat.' : 'Built-in help looks up instructions on this device.'} Keep credentials and personal details out of chat.</small>`,
      'chat',
    );
    if (study && studyReady()) {
      at('studyFile').onclick = downloadStudy;
      at('clearStudy').onclick = () => {
        forgetStudy();
        panel.close();
        if (document.getElementById('saveNotes')) builder.home('practice');
      };
    }
    if (building)
      at('commitBuild').onclick = () => {
        try {
          const target = builder.save();
          panel.close();
          builder.home(target);
        } catch {
          status('Unable to save. Check browser storage settings.');
        }
      };
    if (!local)
      at('toModel').onclick = () => {
        if (inInterview()) {
          status('End the current interview before changing models.');
          return;
        }
        settings(chat);
      };
    at('forget').onclick = () => {
      if (!local) clear();
      chat();
    };
    bindSpeech('chatVoice', (type) => {
      if (type === 'output' && !voice.busy()) {
        voice.cancel();
        status('');
      }
    });
    const status = (t) => {
      if (!signal.aborted) at('chatStatus').textContent = t;
    };
    function draw() {
      const thread = at('messages');
      thread.innerHTML =
        `<div class="bubble">${esc(first)}</div>` +
        conversation
          .map(
            ([who, t]) =>
              `<div class="bubble ${who === 'You' ? 'mine' : ''}"><b>${who}</b>${esc(t)}</div>`,
          )
          .join('');
      thread.scrollTop = thread.scrollHeight;
      at('suggestions').hidden = local || conversation.length > 0;
      if (building) at('commitBuild').hidden = !builder.ready();
    }
    function controls() {
      at('chatMic').disabled = chatPending;
      at('chatMic').innerHTML = voice.busy() ? I('CircleStop', 19) : micIcon;
      at('chatMic').setAttribute('aria-label', voice.busy() ? 'Finish speaking' : 'Speak a question');
      at('send').disabled = chatPending || voice.busy();
      at('chatVoice').disabled = voice.busy();
      at('chatVoiceOut').disabled = voice.busy() || chatPending;
      at('suggestions')
        .querySelectorAll('button')
        .forEach((x) => (x.disabled = voice.busy()));
      at('askText').disabled = voice.busy();
    }
    async function send(text) {
      text = text.trim().slice(0, 1200);
      if (!text || chatPending || voice.busy() || signal.aborted) return;
      voice.cancel();
      const action = !local && intent(text);
      if (action) {
        if (inInterview())
          return status('End your interview before opening the builder or study guide.');
        return chat(action);
      }
      chatPending = true;
      controls();
      at('askText').value = '';
      conversation.push(['You', text]);
      if (conversation.length > 30) conversation.shift();
      draw();
      status('Thinking…');
      try {
        const reply = building
          ? builder.reply(text)
          : connected
            ? await ai.ask(
                'guide',
                { guide: guide.map((g) => g[1]), screen: screen(), conversation: history.slice(-7) },
                signal,
              )
            : lookupHelp(text);
        if (signal.aborted) return;
        conversation.push([connected && !local ? 'Roleboard' : 'Guide', reply]);
        draw();
        status('');
        if (read && !document.hidden)
          voice.speak(reply, {
            loading: () => status('Preparing audio…'),
            start: () => status('Speaking…'),
            end: () => status(''),
            error: status,
          });
      } catch (e) {
        if (!signal.aborted) {
          status(e.message);
          at('askText').value = text;
        }
      } finally {
        if (!signal.aborted) {
          chatPending = false;
          controls();
          at('askText').focus();
        }
      }
    }
    at('readBack').onchange = (e) => {
      read = e.target.checked;
      if (!read && !voice.busy()) {
        voice.cancel();
        status('');
      }
    };
    at('chatForm').onsubmit = (e) => {
      e.preventDefault();
      send(at('askText').value);
    };
    for (const chip of at('suggestions').querySelectorAll('button'))
      chip.onclick = () => send(chip.textContent);
    at('chatMic').onclick = () => {
      if (voice.busy()) {
        voice.finish();
        return;
      }
      read = true;
      at('readBack').checked = true;
      voice.listen(at('chatVoice').value, {
        status: (t) => {
          controls();
          status(t);
        },
        partial: status,
        done: (t) => {
          controls();
          send(t);
        },
        error: (t) => {
          controls();
          status(t);
        },
      });
    };
    draw();
    if (!study) at('askText').focus();
    if (local && read) voice.speak(first, { start() {}, end() {}, error: status });
  }
  function advise({ name, task, info, data }) {
    const model = ai.state();
    const back = () => advise({ name, task, info, data });
    if (!model) {
      settings(back);
      at('goBack').textContent = 'Cancel';
      at('goBack').onclick = () => panel.close();
      return;
    }
    const signal = open(
      name,
      `${badge()}<p>${esc(info)}</p>
  <details><summary>Review exactly what you will share</summary><pre class="payload">${esc(JSON.stringify(data, null, 2))}</pre></details>
  <small>${model.provider === 'router' ? 'Your selected cloud model receives this information. Usage may cost credits.' : 'Processing uses your chosen local model.'} Check every suggestion. Nothing changes automatically.</small>
  <button id="askModel" class="btn primary">${I('Sparkles', 18)}Ask my model</button>
  <p id="warning" role="status"></p><div class="suggestion" id="suggestion" hidden></div>
  <button id="copyResult" class="btn" hidden>Copy suggestion</button>`,
      'assist',
    );
    at('toModel').onclick = () => settings(back);
    at('askModel').onclick = async () => {
      warning('Working…');
      at('askModel').disabled = true;
      try {
        const result = await ai.ask(task, data, signal);
        if (signal.aborted) return;
        at('suggestion').textContent = result;
        at('suggestion').hidden = false;
        at('copyResult').hidden = false;
        at('askModel').hidden = true;
        warning('');
        at('copyResult').onclick = async () => {
          try {
            await navigator.clipboard.writeText(result);
            warning('Copied.');
          } catch {
            warning('Select the suggestion and copy it manually.');
          }
        };
      } catch (e) {
        if (!signal.aborted) {
          warning(e.message);
          at('askModel').disabled = false;
        }
      }
    };
  }
  function pause() {
    const recording = voice.busy();
    voice.cancel();
    if (mode === 'chat' && panel.open && recording) chat();
  }
  return { clear, settings, chat, advise, pause };
}
