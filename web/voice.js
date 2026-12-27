// One active turn at a time. A canceled operation may not attach a late stream.
export const micIcon =
  '<svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" stroke="currentColor" stroke-width="1.9" fill="none" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>';
const notes = {
  local: 'English on this device. Requires local speech support and may download a language pack.',
  browser:
    'Your browser may send microphone audio to its speech service. Select this only if you agree.',
  whisper:
    'Sends each audio answer to Whisper through your OpenRouter account. Transcription may cost extra.',
};
const choices = { chat: 'local', interview: 'local' };
const output = { chat: 'local', interview: 'local' };
const outputNotes = {
  local: 'Uses an installed English voice. If none is available, try Browser voice.',
  browser: 'Your browser may send the text it reads to its voice service.',
  router:
    'Sends reply text to Voxtral via your OpenRouter account. Each spoken reply or replay may cost credits.',
};
const channelFor = (id) => (id === 'chatVoice' ? 'chat' : 'interview');
export function resetSpeech() {
  choices.chat = choices.interview = output.chat = output.interview = 'local';
}
export function speechOptions(ai, id) {
  const modes = [
    ['local', 'On this device'],
    ['browser', 'Browser speech'],
    ...(ai.state()?.provider === 'router' ? [['whisper', 'Whisper · OpenRouter']] : []),
  ];
  const group = channelFor(id);
  if (!modes.some(([key]) => key === choices[group])) choices[group] = 'local';
  const choice = choices[group];
  const speakers = [
    ['local', 'On this device'],
    ['browser', 'Browser voice'],
  ];
  if (ai.state()?.provider === 'router') speakers.push(['router', 'Voxtral · OpenRouter']);
  else if (output[group] === 'router') output[group] = 'local';
  const selected = output[group];
  return `<div class="stack tight voice-setting"><label>Speech recognition<select id="${id}">${modes.map(([k, v]) => `<option value="${k}" ${k === choice ? 'selected' : ''}>${v}</option>`).join('')}</select></label><small id="${id}Info">${notes[choice]}</small>
    <label>Read-aloud voice<select id="${id}Out">${speakers.map(([k, v]) => `<option value="${k}" ${k === selected ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <small id="${id}OutInfo">${outputNotes[selected]}</small></div>`;
}
export function bindSpeech(id, change) {
  const menu = document.getElementById(id);
  const speaker = document.getElementById(id + 'Out');
  speaker.onchange = () => {
    const key = (output[channelFor(id)] = speaker.value);
    document.getElementById(id + 'OutInfo').textContent = outputNotes[key];
    change?.('output');
  };
  menu.onchange = () => {
    const choice = (choices[channelFor(id)] = menu.value);
    document.getElementById(id + 'Info').textContent = notes[choice];
    change?.();
  };
}
export function stopTracks(stream) {
  stream?.getTracks().forEach((t) => t.stop());
}
export function createCamera() {
  let stream,
    generation = 0;
  function stop(video) {
    generation++;
    stopTracks(stream);
    stream = null;
    if (video) video.srcObject = null;
  }
  async function start(video, ended) {
    stop(video);
    const id = generation;
    if (!navigator.mediaDevices?.getUserMedia)
      throw Error('This browser has no camera access. You can still practice by voice.');
    let media;
    try {
      media = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    } catch {
      if (generation === id)
        throw Error('Camera unavailable. Check permissions or continue without video.');
      return false;
    }
    if (generation !== id) {
      stopTracks(media);
      return false;
    }
    stream = media;
    video.srcObject = stream;
    stream.getVideoTracks()[0].onended = () => {
      if (id === generation) {
        stop(video);
        ended();
      }
    };
    try {
      await video.play();
    } catch {
      if (generation === id) {
        stop(video);
        throw Error('Unable to show the camera preview. Try again.');
      }
    }
    return generation === id;
  }
  return { start, stop };
}
const noLocal =
  'Local speech is unavailable. Choose Browser speech if you agree to its audio processing, or connect OpenRouter for Whisper.';
const reasons = {
  'not-allowed': 'Allow microphone access in site permissions and try again.',
  'service-not-allowed':
    'Speech access is blocked here. Check permissions or choose a different speech service.',
  'audio-capture': 'No microphone detected. Check your audio input and try again.',
  'no-speech': 'No words were heard. Try again when you are ready.',
  network: 'Speech recognition could not connect. Try another speech option.',
  'language-not-supported': noLocal,
};
export function createVoice(ai, channel = 'interview') {
  globalThis.speechSynthesis?.getVoices();
  let playback,
    active,
    speaking = false,
    counter = 0;
  function cancel() {
    ++counter;
    if (playback) {
      const previous = playback;
      playback = null;
      previous.abort.abort();
      if (previous.audio) {
        previous.audio.pause();
        previous.audio.removeAttribute('src');
      }
      if (previous.url) URL.revokeObjectURL(previous.url);
    }
    if (speaking) {
      speaking = false;
      globalThis.speechSynthesis?.cancel();
    }
    const s = active;
    active = null;
    if (!s) return;
    clearTimeout(s.timer);
    s.abort.abort();
    try {
      s.rec?.abort();
    } catch {}
    if (s.tape?.state === 'recording') {
      s.tape.onstop = null;
      s.tape.stop();
    }
    stopTracks(s.stream);
  }
  async function speak(text, { start, end, error, loading }) {
    cancel();
    const t = counter,
      engine = globalThis.speechSynthesis;
    if (output[channel] === 'router') {
      const play = (playback = { abort: new AbortController() });
      const fail = (m) => {
        if (t === counter) {
          cancel();
          error(m);
        }
      };
      try {
        loading?.();
        const clip = await ai.readAloud(text, play.abort.signal);
        if (t !== counter) return;
        play.url = URL.createObjectURL(clip);
        const audio = (play.audio = new Audio(play.url));
        audio.onplaying = () => {
          if (t === counter) start();
        };
        audio.onended = () => {
          if (t === counter) {
            cancel();
            end();
          }
        };
        audio.onerror = () => fail('Unable to play audio. Change the read-aloud voice.');
        await audio.play();
      } catch (e) {
        fail(e.name === 'NotAllowedError' ? 'Enable audio playback for this site.' : e.message);
      }
      return;
    }
    if (!engine || !globalThis.SpeechSynthesisUtterance) {
      error('Browser audio is unavailable. Try a cloud read-aloud voice.');
      return;
    }
    const line = new SpeechSynthesisUtterance(text);
    line.lang = 'en-US';
    line.rate = 1;
    const voices = engine.getVoices(),
      local = voices.find((v) => v.localService && v.lang.toLowerCase().startsWith('en'));
    if (output[channel] === 'local' && !local) {
      error('No local English voice found. Change Read-aloud voice and press Replay.');
      return;
    }
    if (output[channel] === 'local') line.voice = local;
    else {
      const browserVoice = voices.find((v) => !v.localService && v.lang.toLowerCase().startsWith('en'));
      if (browserVoice) line.voice = browserVoice;
    }
    speaking = true;
    line.onstart = () => {
      if (counter === t) start();
    };
    line.onend = () => {
      if (counter === t) {
        speaking = false;
        end();
      }
    };
    line.onerror = () => {
      if (counter === t) {
        speaking = false;
        error('Could not read aloud. Check your audio and use Replay.');
      }
    };
    try {
      engine.speak(line);
    } catch {
      line.onerror();
    }
  }
  function finish() {
    const s = active;
    if (!s || s.finishing) return;
    if (!s.rec && !s.tape) {
      cancel();
      s.error('Microphone canceled.');
      return;
    }
    s.finishing = true;
    clearTimeout(s.timer);
    s.status('Transcribing…');
    try {
      if (s.rec) s.rec.stop();
      else {
        s.tape.stop();
        stopTracks(s.stream);
      }
    } catch {
      s.fail('Speech stopped. Please try again.');
    }
  }
  async function listen(mode, { status, partial, done, error }) {
    cancel();
    const s = (active = { abort: new AbortController(), error, status });
    s.fail = (reason) => {
      if (s !== active) return;
      cancel();
      error(reason);
    };
    const submit = (text) => {
      if (s !== active) return;
      if (!text.trim()) {
        s.fail(reasons['no-speech']);
        return;
      }
      cancel();
      done(text.trim().slice(0, 3500));
    };
    status('Opening microphone…');
    try {
      if (mode === 'whisper') {
        if (
          ai.state()?.provider !== 'router' ||
          !globalThis.MediaRecorder ||
          !navigator.mediaDevices?.getUserMedia
        )
          throw Error('Whisper requires a connected OpenRouter account and an audio recorder.');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        if (active !== s) {
          stopTracks(stream);
          return;
        }
        s.stream = stream;
        const chunks = [],
          tape = (s.tape = new MediaRecorder(stream));
        tape.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        tape.onerror = () => s.fail('Recording failed. Check microphone access.');
        tape.onstop = async () => {
          stopTracks(stream);
          if (active !== s) return;
          if (!s.finishing) {
            s.fail('Microphone disconnected. Try again.');
            return;
          }
          try {
            submit(await ai.transcribe(new Blob(chunks, { type: tape.mimeType }), s.abort.signal));
          } catch (e) {
            s.fail(e.message);
          }
        };
        tape.start();
        status('Listening…');
        s.timer = setTimeout(finish, 120000);
        return;
      }
      const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
      if (!Recognition)
        throw Error(
          'Speech recognition is unavailable here. Try a supported browser or connect OpenRouter for Whisper.',
        );
      const rec = new Recognition();
      if (mode === 'local') {
        if (!('processLocally' in rec)) throw Error(noLocal);
        rec.processLocally = true;
        const options = { langs: ['en-US'], processLocally: true };
        if (Recognition.available) {
          const available = await Recognition.available(options).catch(() => null);
          if (active !== s) return;
          if (available === 'unavailable' || !available) throw Error(noLocal);
          if (available !== 'available') {
            status('Preparing the English language pack…');
            if (!Recognition.install || !(await Recognition.install(options))) throw Error(noLocal);
            if (s !== active) return;
          }
        }
      } else if (mode !== 'browser') throw Error('Choose a speech option.');
      s.rec = rec;
      let phrase = '';
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onstart = () => {
        if (s === active) status('Listening…');
      };
      rec.onresult = (e) => {
        if (s !== active) return;
        phrase = Array.from(e.results, (r) => r[0].transcript)
          .join(' ')
          .trim()
          .slice(0, 3500);
        partial(phrase);
      };
      rec.onerror = (e) => s.fail(reasons[e.error] || 'Speech recognition stopped. Please try again.');
      rec.onend = () => submit(phrase);
      rec.start();
      s.timer = setTimeout(finish, 120000);
    } catch (e) {
      s.fail(
        e.name === 'NotAllowedError'
          ? reasons['not-allowed']
          : e.name === 'NotFoundError'
            ? reasons['audio-capture']
            : e.message,
      );
    }
  }
  return { listen, finish, cancel, speak, busy: () => !!active };
}
