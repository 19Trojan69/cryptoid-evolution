// Diagnostic branch only. Original gain->destination route remains connected.
class StartupOutputTap extends AudioWorkletProcessor {
  constructor() {
    super(); this.active = false; this.samples = []; this.count = 0;
    this.phase = 0; this.sum = 0; this.averaged = 0; this.firstFrame = null;
    this.port.onmessage = event => { if (event.data === 'start') this.active = true; };
  }
  flush(complete = false) {
    const pcm = new Int16Array(this.samples); this.samples = [];
    this.port.postMessage({ pcm: pcm.buffer, count: this.count, sampleRate,
      firstFrame: this.firstFrame, frame: currentFrame, complete }, [pcm.buffer]);
  }
  process(inputs) {
    if (!this.active) return true;
    this.firstFrame ??= currentFrame;
    const channels = inputs[0], frames = channels[0]?.length ?? 128;
    for (let frame = 0; frame < frames; frame++) {
      let mono = 0;
      for (const channel of channels) mono += channel[frame] ?? 0;
      if (channels.length) mono /= channels.length;
      this.sum += mono; this.averaged++; this.phase += 16000;
      if (this.phase >= sampleRate) {
        this.phase -= sampleRate;
        this.samples.push(Math.max(-32768, Math.min(32767, Math.round(this.sum / this.averaged * 32767))));
        this.sum = 0; this.averaged = 0; this.count++;
        if (this.count === 80000) { this.flush(true); this.active = false; return false; }
        if (this.samples.length === 2048) this.flush();
      }
    }
    return true;
  }
}
registerProcessor('startup-output-tap', StartupOutputTap);
