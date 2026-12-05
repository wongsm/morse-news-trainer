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

  /**
   * Short, soft feedback sound for letter mode, separate from the Morse tones.
   * Right: two quick rising notes. Wrong: two low, gently falling notes.
   * Returns how long it lasts, in seconds.
   */
  feedback(correct, volume = 0.7) {
    const ctx = this.unlock();
    const level = Math.pow(Math.min(1, Math.max(0, volume)), 2) * 0.22;
    if (level < 0.001) return 0; // volume turned right down: no sound
    const notes = correct
      ? [[784, 0, 0.12], [1047, 0.09, 0.2]] // G5 then C6
      : [[294, 0, 0.18], [247, 0.14, 0.26]]; // D4 then B3
    const t0 = ctx.currentTime + 0.01;
    for (const [freq, start, len] of notes) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const a = t0 + start;
      gain.gain.setValueAtTime(0.0001, a);
      gain.gain.exponentialRampToValueAtTime(level, a + 0.02); // soft attack
      gain.gain.exponentialRampToValueAtTime(0.0001, a + len); // gentle fade
      osc.connect(gain).connect(ctx.destination);
      osc.start(a);
      osc.stop(a + len + 0.02);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    }
    return Math.max(...notes.map(([, start, len]) => start + len));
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
