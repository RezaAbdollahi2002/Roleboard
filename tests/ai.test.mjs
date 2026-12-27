import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  makeConnection,
  authorization,
  validModel,
  modelList,
  makePrompt,
  findRoles,
  spokenResponse,
} from '../web/intelligence.js';
import { createVoice, createCamera } from '../web/voice.js';
import { lookupHelp } from '../web/assistant.js';
import worker from '../worker/index.js';

function inject(t, object, name, value) {
  const old = Object.getOwnPropertyDescriptor(object, name);
  Object.defineProperty(object, name, { configurable: true, value });
  t.after(() => {
    if (old) Object.defineProperty(object, name, old);
    else delete object[name];
  });
}
test('Role selection matches multiple words in any order and excludes incomplete and archived roles', () => {
  const role = { company: 'Orbit Labs', title: 'Machine Learning Engineer', location: 'New York' };
  const records = [
    { title: 'Data Scientist', company: 'Other' },
    role,
    { ...role, stage: 'archived' },
    { ...role, linkOnly: true },
  ];
  assert.deepEqual(findRoles(records, ' learning  ORBIT New '), [role]);
  assert.deepEqual(findRoles(records, 'not-in-list'), []);
  assert.equal(findRoles(records).length, 2);
});
test('The local guide answers common questions without invoking a model', () => {
  for (const [q, answer] of [
    ['How does scoring work?', /2 points/],
    ['How do I import a job?', /HTTPS/],
    ['How do I find jobs?', /Search boards/],
    ['Practice an interview', /Finish answer/],
    ['Which model?', /OpenRouter/],
    ['How do I apply?', /Only you submit/],
    ['Why is my mic failing?', /microphone/],
    ['How does Roleboard work?', /sample jobs/],
  ])
    assert.match(lookupHelp(q), answer);
});
test('No connection means zero AI or transcription requests, even after disconnect', async (t) => {
  const c = makeConnection(),
    spy = t.mock.method(globalThis, 'fetch', () => assert.fail());
  await assert.rejects(c.ask('guide', {}), /own model/);
  c.set('router', 'test/alpha', 'fixture');
  c.disconnect();
  await assert.rejects(c.ask('resume', {}), /own model/);
  await assert.rejects(c.transcribe(new Blob(), new AbortController().signal), /Connect/);
  assert.equal(spy.mock.calls.length, 0);
});
test('Every AI feature uses exactly the individual tab’s model and credential', async (t) => {
  const a = makeConnection(),
    b = makeConnection();
  a.set('router', 'sample/one', 'alpha');
  b.set('router', 'sample/two', 'beta');
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(init.credentials, 'omit');
    assert.equal(init.redirect, 'error');
    const { model, messages } = JSON.parse(init.body);
    assert.equal(init.headers.Authorization, model === 'sample/one' ? 'Bearer alpha' : 'Bearer beta');
    assert.equal(messages[0].role, 'system');
    assert.match(messages[0].content, /untrusted data/);
    calls.push(model);
    return Response.json({ choices: [{ message: { content: ' A reply ' } }] });
  });
  for (const task of [
    'guide',
    'search',
    'resume',
    'application',
    'report',
    'job',
    'opener',
    'turn',
    'recap',
  ])
    assert.equal(await a.ask(task, { data: 'test' }), 'A reply');
  assert.deepEqual(calls, Array(9).fill('sample/one'));
  assert.equal(JSON.stringify(a.state()).includes('alpha'), false);
  a.disconnect();
  await b.ask('guide', {});
  assert.equal(calls.at(-1), 'sample/two');
});
test('Authorization uses a unique challenge and refuses a callback for another tab', async (t) => {
  const a = await authorization('https://app.example'),
    b = await authorization('https://app.example');
  const params = new URL(a.url).searchParams;
  assert.notEqual(a.state, b.state);
  assert.equal(params.get('state'), a.state);
  assert.equal(params.get('code_challenge_method'), 'S256');
  assert.equal(params.get('callback_url'), 'https://app.example/');
  assert.ok(!a.url.includes(a.verifier));
  const c = makeConnection(),
    signal = new AbortController().signal;
  const auth = t.mock.method(globalThis, 'fetch', async (url, req) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/auth/keys');
    assert.equal(JSON.parse(req.body).code_verifier, a.verifier);
    return Response.json({ key: 'placeholder' });
  });
  await assert.rejects(
    c.connectRouter('test/model', a, { code: 'one', state: b.state }, signal),
    /did not match/,
  );
  assert.equal(auth.mock.calls.length, 0);
  await c.connectRouter('test/model', a, { code: 'one', state: a.state }, signal);
  assert.equal(c.state().label, 'test/model');
  c.changeRouterModel('other/another');
  assert.equal(c.state().label, 'other/another');
});
test('Catalog excludes unsuitable modes and arbitrary endpoints', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      data: [
        { id: 'vendor/name' },
        { id: 'https://other.example' },
        { id: 'vendor/picture', architecture: { output_modalities: ['image'] } },
      ],
    }),
  );
  assert.equal(validModel('openrouter/auto'), false);
  assert.deepEqual(await modelList(), [{ id: 'vendor/name', name: 'vendor/name' }]);
});
test('Cloud errors are safe and never fall through to another account', async (t) => {
  const c = makeConnection();
  c.set('router', 'test/model', 'secret');
  const spy = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('raw private error', { status: 402 }),
  );
  await assert.rejects(c.ask('report', {}), /own provider/);
  assert.equal(spy.mock.calls.length, 1);
  assert.throws(() => makePrompt('submit', {}), /Unsupported/);
  assert.throws(() => makePrompt('resume', { text: 'x'.repeat(50000) }), /Too much/);
});
test('Local browser and desktop connections never send a cloud request', async (t) => {
  const c = makeConnection();
  let destroyed = false;
  inject(t, globalThis, 'LanguageModel', {
    create: async () => ({ prompt: async () => 'on device', destroy: () => (destroyed = true) }),
  });
  c.set('device', 'browser');
  assert.equal(await c.ask('guide', {}), 'on device');
  assert.ok(destroyed);
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, '/api/assist');
    assert.equal(JSON.parse(init.body).model, 'model:test');
    assert.ok(!init.headers.Authorization);
    return Response.json({ reply: 'desktop' });
  });
  c.set('ollama', 'model:test');
  assert.equal(await c.ask('resume', {}), 'desktop');
});
test('Hosted runtime has no owner-funded AI endpoint', async () => {
  for (const p of ['assist', 'interview', 'submit']) {
    const r = await worker.fetch(new Request('https://app.example/api/' + p, { method: 'POST' }), {});
    assert.equal(r.status, 405);
  }
});
test('A late camera permission grant cannot restore a stopped stream', async (t) => {
  let release,
    stopped = 0;
  const video = { srcObject: null, play: async () => {} };
  const media = {
    getTracks: () => [
      {
        stop() {
          stopped++;
        },
      },
    ],
    getVideoTracks: () => [{}],
  };
  inject(t, navigator, 'mediaDevices', {
    getUserMedia: (constraints) => {
      assert.equal(constraints.audio, false);
      return new Promise((resolve) => {
        release = resolve;
      });
    },
  });
  const c = createCamera(),
    pending = c.start(video, () => {});
  c.stop(video);
  release(media);
  assert.equal(await pending, false);
  assert.equal(stopped, 1);
  assert.equal(video.srcObject, null);
  const next = c.start(video, () => {});
  release(media);
  assert.equal(await next, true);
  assert.equal(video.srcObject, media);
  c.stop(video);
  assert.equal(stopped, 2);
  assert.equal(video.srcObject, null);
});
test('Voice answers produce one transcript, discard canceled input and stay on-device by default', async (t) => {
  let recognition;
  class Recognition {
    processLocally = false;
    constructor() {
      recognition = this;
    }
    start() {
      this.onstart();
    }
    stop() {
      this.onend();
    }
    abort() {}
  }
  inject(t, globalThis, 'SpeechRecognition', Recognition);
  const heard = [],
    voice = createVoice(makeConnection()),
    events = { status() {}, partial() {}, error: assert.fail, done: (text) => heard.push(text) };
  await voice.listen('local', events);
  assert.ok(recognition.processLocally);
  recognition.onresult({ results: [[{ transcript: 'My answer' }]] });
  voice.finish();
  recognition.onend();
  assert.deepEqual(heard, ['My answer']);
  await voice.listen('browser', events);
  assert.equal(recognition.processLocally, false);
  voice.cancel();
  recognition.onresult({ results: [[{ transcript: 'Discard' }]] });
  recognition.onend();
  assert.deepEqual(heard, ['My answer']);
});
test('Unavailable offline speech never starts online recognition automatically', async (t) => {
  let message;
  inject(
    t,
    globalThis,
    'SpeechRecognition',
    class {
      start() {
        assert.fail();
      }
    },
  );
  const voice = createVoice(makeConnection());
  await voice.listen('local', { status() {}, error: (e) => (message = e) });
  assert.match(message, /Local speech is unavailable/);
  assert.equal(voice.busy(), false);
});
test('Optional transcription uploads only a separate audio clip via the user connection', async (t) => {
  const c = makeConnection();
  c.set('router', 'sample/one', 'fixture');
  t.mock.method(globalThis, 'fetch', async (url, { headers, body }) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/audio/transcriptions');
    assert.equal(headers.Authorization, 'Bearer fixture');
    assert.equal(body.get('model'), 'openai/whisper-1');
    assert.equal(body.get('file').name, 'voice.webm');
    assert.deepEqual([...body.keys()], ['model', 'file', 'language']);
    return Response.json({ text: 'spoken answer' });
  });
  assert.equal(
    await c.transcribe(new Blob(['audio'], { type: 'audio/webm' }), new AbortController().signal),
    'spoken answer',
  );
});
test('Voice-only room has no editable response and splits model follow-ups', async () => {
  const source = await readFile('web/studio.js', 'utf8');
  const room = source.slice(source.indexOf('function join('), source.indexOf('function say('));
  assert.match(room, /micBtn/);
  assert.doesNotMatch(room, /<input|<textarea|contenteditable/i);
  assert.deepEqual(
    spokenResponse('Feedback: Nice detail.\nQuestion: How did you test it?', 'fallback', false),
    ['Nice detail.', 'How did you test it?'],
  );
  assert.deepEqual(spokenResponse('Good example.\nWhat next?', '', true), ['Good example.', '']);
});
test('Avatar speech follows playback and ignores stale completion after interruption', (t) => {
  let current;
  const transitions = [];
  inject(
    t,
    globalThis,
    'SpeechSynthesisUtterance',
    class {
      constructor(text) {
        this.text = text;
      }
    },
  );
  inject(t, globalThis, 'speechSynthesis', {
    getVoices: () => [
      { localService: false, lang: 'en-US' },
      { localService: true, lang: 'en-US' },
    ],
    cancel() {
      transitions.push('cancel');
    },
    speak(line) {
      current = line;
      line.onstart();
    },
  });
  const voice = createVoice(makeConnection());
  const callbacks = {
    start: () => transitions.push('speaking'),
    end: () => transitions.push('ready'),
    error: assert.fail,
  };
  voice.speak('Question', callbacks);
  assert.ok(current.voice.localService);
  const previous = current;
  voice.speak('Next', callbacks);
  previous.onend();
  current.onend();
  assert.deepEqual(transitions, ['speaking', 'cancel', 'speaking', 'ready']);
});
test('Separate speech preferences keep chat consent from switching interview capture online', async (t) => {
  const { bindSpeech, speechOptions, resetSpeech } = await import('../web/voice.js');
  const menu = { value: 'browser' };
  inject(t, globalThis, 'document', { getElementById: () => menu });
  bindSpeech('chatVoice');
  menu.onchange();
  const ai = makeConnection();
  assert.match(speechOptions(ai, 'chatVoice'), /value="browser" selected/);
  assert.match(speechOptions(ai, 'inRoomVoice'), /value="local" selected/);
  resetSpeech();
  assert.match(speechOptions(ai, 'chatVoice'), /value="local" selected/);
});
test('Optional cloud playback uses the visitor account and sends only the phrase to read', async (t) => {
  const c = makeConnection(),
    signal = new AbortController().signal;
  await assert.rejects(c.readAloud('Test', signal), /Connect OpenRouter/);
  c.set('router', 'test/one', 'fixture');
  t.mock.method(globalThis, 'fetch', async (url, { headers, body }) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/audio/speech');
    assert.equal(headers.Authorization, 'Bearer fixture');
    const data = JSON.parse(body);
    assert.deepEqual(Object.keys(data).sort(), ['input', 'model', 'response_format', 'voice']);
    assert.equal(data.input, 'Hello');
    assert.equal(data.response_format, 'mp3');
    return new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'audio/mpeg' } });
  });
  const clip = await c.readAloud('Hello', signal);
  assert.equal(clip.type, 'audio/mpeg');
  assert.equal(clip.size, 3);
});
test('Missing local voices do not trigger a paid request. Stopping optional playback cancels pending audio.', async (t) => {
  const { bindSpeech, speechOptions, resetSpeech } = await import('../web/voice.js');
  resetSpeech();
  t.after(resetSpeech);
  const nodes = {};
  inject(t, globalThis, 'document', { getElementById: (id) => (nodes[id] ??= {}) });
  inject(t, globalThis, 'speechSynthesis', { getVoices: () => [], speak: assert.fail });
  inject(t, globalThis, 'SpeechSynthesisUtterance', class {});
  let count = 0,
    signal,
    resolve,
    notice;
  const conn = {
    state: () => ({ provider: 'router' }),
    readAloud: async (_, s) => {
      count++;
      signal = s;
      return new Promise((done) => (resolve = done));
    },
  };
  const voice = createVoice(conn);
  const events = { start: assert.fail, end: assert.fail, error: (m) => (notice = m) };
  await voice.speak('hello', events);
  assert.match(notice, /No local English voice/);
  assert.equal(count, 0);
  bindSpeech('setupVoice');
  nodes.setupVoiceOut.value = 'router';
  nodes.setupVoiceOut.onchange();
  assert.match(speechOptions(conn, 'chatVoice'), /value="local" selected>On this device/);
  const playing = voice.speak('test', events);
  assert.equal(count, 1);
  voice.cancel();
  assert.ok(signal.aborted);
  resolve(new Blob(['x']));
  await playing;
});
