// Plays Morse tones with the Web Audio API.
// Tones are scheduled on the audio clock, so timing stays exact even at high WPM.
import { buildSchedule, timing } from './morse.js';

/** Add a quiet note at twice the pitch to each note, so small speakers can play it. */
function withOvertones(notes, level = 0.35) {
  return notes.flatMap((n) => [n, { ...n, freq: n.freq * 2, to: n.to && n.to * 2, gain: (n.gain ?? 1) * level }]);
}

// Soft right/wrong sounds for letter mode. Each note: frequency (Hz), start and length (s),
// optional pitch sweep (to), wave type, relative loudness (gain) and attack time.
export const ANSWER_SOUNDS = {
  right: {
    a: { label: 'A. Two-note rise', notes: [{ freq: 784, start: 0, len: 0.12 }, { freq: 1047, start: 0.09, len: 0.2 }] },
    b: { label: 'B. Soft chime', notes: [{ freq: 1319, start: 0, len: 0.45, attack: 0.005 }, { freq: 2637, start: 0, len: 0.25, attack: 0.005, gain: 0.25 }] },
    c: { label: 'C. Three-note chord', notes: [{ freq: 523, start: 0, len: 0.13 }, { freq: 659, start: 0.09, len: 0.14 }, { freq: 784, start: 0.18, len: 0.26 }] },
    d: { label: 'D. Wooden tok', notes: [{ freq: 620, start: 0, len: 0.09, attack: 0.003 }, { freq: 1550, start: 0, len: 0.04, attack: 0.002, gain: 0.3 }] },
    e: { label: 'E. Gentle pop', notes: [{ freq: 420, to: 950, sweep: 0.05, start: 0, len: 0.09, attack: 0.005 }] },
  },
  // Phone speakers can't play deep notes (below ~400 Hz), so the "low" wrong sounds sit
  // around 330–520 Hz and each note carries a quiet overtone (twice the pitch) that
  // small speakers reproduce well.
  wrong: {
    a: { label: 'A. Two-note fall', notes: withOvertones([{ freq: 494, start: 0, len: 0.18 }, { freq: 415, start: 0.14, len: 0.26 }]) },
    b: { label: 'B. Low hum', notes: withOvertones([{ freq: 392, start: 0, len: 0.3, attack: 0.05 }]) },
    c: { label: 'C. Soft "uh-oh"', notes: withOvertones([{ freq: 523, start: 0, len: 0.14 }, { freq: 440, start: 0.17, len: 0.3 }]) },
    d: { label: 'D. Muted thud', notes: withOvertones([{ freq: 330, to: 200, start: 0, len: 0.14, attack: 0.004, gain: 1.2 }], 0.5) },
  },
};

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
      // Everything plays through a limiter, so sounds can be loud without distorting.
      this.out = this.ctx.createDynamicsCompressor();
      this.out.threshold.value = -4;
      this.out.knee.value = 4;
      this.out.ratio.value = 12;
      this.out.attack.value = 0.002;
      this.out.release.value = 0.1;
      this.out.connect(this.ctx.destination);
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
    osc.connect(gain).connect(this.out);

    const level = Math.min(1, Math.max(0, opts.volume)) * 0.85;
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
   * style: a key of ANSWER_SOUNDS.right / .wrong. Returns how long it lasts, in seconds.
   */
  feedback(correct, volume = 0.7, style = 'a') {
    const set = correct ? ANSWER_SOUNDS.right : ANSWER_SOUNDS.wrong;
    const sound = set[style] || set.a;
    const ctx = this.unlock();
    // Wrong sounds a little quieter than right ones, so they stay gentle.
    const level = Math.min(1, Math.max(0, volume)) * (correct ? 0.6 : 0.5);
    if (level < 0.001) return 0; // volume turned right down: no sound
    const t0 = ctx.currentTime + 0.01;
    for (const n of sound.notes) {
      const osc = ctx.createOscillator();
      osc.type = n.type || 'sine';
      const a = t0 + n.start;
      osc.frequency.setValueAtTime(n.freq, a);
      if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, a + (n.sweep || n.len));
      const gain = ctx.createGain();
      const peak = level * (n.gain ?? 1);
      gain.gain.setValueAtTime(0.0001, a);
      gain.gain.exponentialRampToValueAtTime(peak, a + (n.attack ?? 0.02)); // soft start
      gain.gain.exponentialRampToValueAtTime(0.0001, a + n.len); // gentle fade
      osc.connect(gain).connect(this.out);
      osc.start(a);
      osc.stop(a + n.len + 0.02);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    }
    return Math.max(...sound.notes.map((n) => n.start + n.len));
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
