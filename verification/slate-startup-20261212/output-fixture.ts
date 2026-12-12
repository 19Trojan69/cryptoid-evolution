import { MusicPlayer } from '/src/pages/musicPlayback';
const source = new URL(location.href).searchParams.get('source')!;
const method = new URL(location.href).searchParams.get('method')!;
const targetSamples = Number(new URL(location.href).searchParams.get('samples') ?? 80000);
if (!Number.isInteger(targetSamples) || targetSamples < 80000 || targetSamples > 960000) throw Error('Invalid capture sample count');
let player: MusicPlayer;
const probe = { source, method, started: 0, done: false, error: '', chunks: [] as Record<string, unknown>[],
  events: [] as Record<string, unknown>[], capturedSamples: 0, outputRate: 16000, sampleRate: 0 };
Object.assign(window, { outputTapProbe: probe });
const observe = (type: string) => {
  const internal = player as unknown as { context?: AudioContext; gain?: GainNode };
  const context = internal?.context;
  probe.events.push({ type, at: performance.now(), wallAt: Date.now(), media: player?.audio.currentTime,
    rate: player?.audio.playbackRate, contextTime: context?.currentTime, contextState: context?.state,
    gain: internal?.gain?.gain.value, currentSource: player?.currentSource,
    ended: player?.audio.ended, error: player?.audio.error?.code ?? null });
};
function createPlayer() {
  player = new MusicPlayer(source, 60); player.audio.loop = false;
  for (const event of ['loadedmetadata', 'playing', 'timeupdate', 'ended', 'error', 'seeked', 'ratechange']) {
    player.audio.addEventListener(event, () => observe(event));
  }
}
async function setup() {
  const button = document.getElementById('start') as HTMLButtonElement;
  if (method === 'immediate-script') {
    button.disabled = false;
    button.addEventListener('click', () => {
      button.disabled = true; createPlayer(); probe.started = performance.now(); observe('start');
      const internal = player as unknown as { prepare(): boolean; context: AudioContext; gain: GainNode };
      if (!internal.prepare()) { probe.error = 'Original graph unavailable'; probe.done = true; return; }
      const context = internal.context; probe.sampleRate = context.sampleRate;
      const tap = context.createScriptProcessor(1024, 2, 1), silent = context.createGain(); silent.gain.value = 0;
      internal.gain.connect(tap); tap.connect(silent).connect(context.destination);
      let phase = 0, sum = 0, averaged = 0, samples: number[] = [];
      const flush = (playbackTime: number, complete = false) => {
        const pcm = new Int16Array(samples); samples = [];
        const bytes = new Uint8Array(pcm.buffer); let text = ''; for (const byte of bytes) text += String.fromCharCode(byte);
        probe.chunks.push({ pcmBase64: btoa(text), count: probe.capturedSamples,
          sampleRate: context.sampleRate, bufferPlaybackTime: playbackTime, complete });
      };
      const timer = setInterval(() => observe('sample'), 50);
      tap.onaudioprocess = event => {
        const input = event.inputBuffer, channels = input.numberOfChannels;
        event.outputBuffer.getChannelData(0).fill(0);
        for (let frame = 0; frame < input.length && !probe.done; frame++) {
          let mono = 0; for (let channel = 0; channel < channels; channel++) mono += input.getChannelData(channel)[frame];
          sum += mono / channels; averaged++; phase += 16000;
          if (phase >= context.sampleRate) {
            phase -= context.sampleRate; samples.push(Math.max(-32768, Math.min(32767, Math.round(sum / averaged * 32767))));
            sum = 0; averaged = 0; probe.capturedSamples++;
            if (probe.capturedSamples === targetSamples) {
              flush(event.playbackTime, true); clearInterval(timer); observe('capture-end');
              player.pause(); probe.done = true; tap.disconnect(); break;
            }
            if (samples.length === 2048) flush(event.playbackTime);
          }
        }
      };
      // The source was constructed, the parallel tap attached, and play invoked
      // synchronously inside this same click. No preload/module await is inserted.
      void player.play().then(ok => { if (!ok) { probe.error = 'Playback denied'; clearInterval(timer); probe.done = true; } });
    }, { once: true });
    return;
  }
  createPlayer();
  // Allocate the actual MusicPlayer graph while suspended, solely so the tap is
  // installed before the first audible frame. No playback or seek is performed.
  const internal = player as unknown as { prepare(): boolean; context: AudioContext; gain: GainNode };
  if (!internal.prepare()) throw Error('Original MusicPlayer graph unavailable');
  const context = internal.context; probe.sampleRate = context.sampleRate;
  await context.audioWorklet.addModule('/@startup-output-worklet.js');
  const tap = new AudioWorkletNode(context, 'startup-output-tap', { numberOfInputs: 1,
    numberOfOutputs: 1, outputChannelCount: [1] });
  const silent = context.createGain(); silent.gain.value = 0;
  internal.gain.connect(tap); tap.connect(silent).connect(context.destination);
  let timer: ReturnType<typeof setInterval>;
  const finish = () => { clearInterval(timer); observe('capture-end'); player.pause(); probe.done = true; };
  tap.port.onmessage = event => {
    const { pcm, ...metadata } = event.data;
    const bytes = new Uint8Array(pcm);
    let text = ''; for (const byte of bytes) text += String.fromCharCode(byte);
    probe.chunks.push({ ...metadata, pcmBase64: btoa(text) });
    probe.capturedSamples = metadata.count;
    if (metadata.complete) finish();
  };
  button.disabled = false;
  button.addEventListener('click', () => {
    button.disabled = true; probe.started = performance.now(); observe('start');
    tap.port.postMessage('start'); void player.play().then(ok => { if (!ok) { probe.error = 'Playback denied'; finish(); } });
    timer = setInterval(() => observe('sample'), 50);
  }, { once: true });
}
void setup().catch(error => { probe.error = String(error); probe.done = true; });
