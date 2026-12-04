// Plays Morse tones with the Web Audio API.
// Tones are scheduled on the audio clock, so timing stays exact even at high WPM.
import { buildSchedule, timing } from './morse.js';

const RAMP = 0.005; // 5 ms fade in/out to avoid clicks
const LEAD_IN = 0.1; // small delay before the first tone

export class MorsePlayer {
  constructor() {
    this.ctx = null;
    this.run = null;
  }

  get state() {
    if (!this.run) return 'stopped';
    return this.ctx.state === 'suspended' ? 'paused' : 'playing';
  }

  /** Must be called from a click or key handler the first time (browser rule). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended' && !this.run) this.ctx.resume();
    return this.ctx;
  }

  /**
   * Play text. opts: { charWpm, overallWpm, freq, volume (0-1) }
   * callbacks: { onChar(i), onTone(on), onEnd() }
   * Returns the schedule (duration etc.).
   */
  play(text, opts, callbacks = {}) {
    this.stop();
    const ctx = this.unlock();
    if (ctx.state === 'suspended') ctx.resume();
    const sched = buildSchedule(text, timing(opts.charWpm, opts.overallWpm));

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = opts.freq;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain).connect(ctx.destination);

    const level = Math.pow(Math.min(1, Math.max(0, opts.volume)), 2) * 0.6;
    const t0 = ctx.currentTime + LEAD_IN;
    for (const { start, end } of sched.tones) {
      const a = t0 + start;
      const b = t0 + end;
      const r = Math.min(RAMP, (end - start) / 3);
      gain.gain.setValueAtTime(0, a);
      gain.gain.linearRampToValueAtTime(level, a + r);
      gain.gain.setValueAtTime(level, b - r);
      gain.gain.linearRampToValueAtTime(0, b);
    }
    osc.start(t0);
    osc.stop(t0 + sched.duration + 0.05);

    const run = { osc, gain, t0, sched, nextChar: 0, nextTone: 0, toneOn: false, callbacks };
    this.run = run;

    // Poll the audio clock to drive the progress display and the flashing light.
    run.timer = setInterval(() => this._tick(run), 10);
    return sched;
  }

  _tick(run) {
    if (this.run !== run) return;
    const now = this.ctx.currentTime - run.t0;
    const { chars, tones, duration } = run.sched;
    const cb = run.callbacks;

    while (run.nextChar < chars.length && chars[run.nextChar].start <= now) {
      cb.onChar?.(chars[run.nextChar].index);
      run.nextChar++;
    }
    while (run.nextTone < tones.length && tones[run.nextTone].end <= now) run.nextTone++;
    const t = tones[run.nextTone];
    const on = !!t && t.start <= now && now < t.end;
    if (on !== run.toneOn) {
      run.toneOn = on;
      cb.onTone?.(on);
    }
    if (now >= duration + 0.05) {
      this._finish(run);
      cb.onEnd?.();
    }
  }

  _finish(run) {
    clearInterval(run.timer);
    try { run.osc.stop(); } catch { /* already stopped */ }
    run.osc.disconnect();
    run.gain.disconnect();
    if (run.toneOn) run.callbacks.onTone?.(false);
    if (this.run === run) this.run = null;
  }

  pause() {
    if (this.run && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.run && this.ctx.state === 'suspended') this.ctx.resume();
  }

  stop() {
    const run = this.run;
    if (!run) return;
    this.run = null;
    this._finish(run);
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }
}
