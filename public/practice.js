// The two typing modes. Each session drives the player and reports back through hooks.
import { timing } from './morse.js';

/**
 * Free typing: the whole text plays at the set speed and the user types along.
 * hooks: { onProgress(fraction), onTone(on), onStatus(text), onDone(typed) }
 */
export class FreeSession {
  constructor(player, text, settings, textarea, hooks) {
    Object.assign(this, { player, text, settings, textarea, hooks });
    this.done = false;
    this.graceTimer = null;
  }

  start() {
    const { textarea, hooks, settings } = this;
    textarea.value = '';
    textarea.disabled = false;
    textarea.focus();
    hooks.onStatus('Playing… type what you hear.');
    this.player.play(this.text, settings, {
      onChar: (i) => hooks.onProgress((i + 1) / this.text.length),
      onTone: hooks.onTone,
      onEnd: () => this.afterAudio(),
    });
  }

  afterAudio() {
    const secs = Number(this.settings.grace);
    if (!secs) return this.finish();
    let left = secs;
    const tick = () => {
      if (this.done) return;
      if (left <= 0) return this.finish();
      this.hooks.onStatus(`Audio finished. Checking in ${left} s… (or press Check now)`);
      left--;
      this.graceTimer = setTimeout(tick, 1000);
    };
    tick();
  }

  get paused() { return this.player.state === 'paused'; }
  togglePause() {
    if (this.player.state === 'playing') { this.player.pause(); this.hooks.onStatus('Paused.'); }
    else if (this.paused) { this.player.resume(); this.hooks.onStatus('Playing… type what you hear.'); this.textarea.focus(); }
  }

  finish() {
    if (this.done) return;
    this.done = true;
    clearTimeout(this.graceTimer);
    this.player.stop();
    this.textarea.disabled = true;
    this.hooks.onDone(this.textarea.value);
  }

  cancel() {
    this.done = true;
    clearTimeout(this.graceTimer);
    this.player.stop();
    this.textarea.disabled = true;
  }
}

/**
 * Letter by letter: play one character, wait for a key, then the next.
 * hooks: { onProgress, onTone, onStatus, onTyped(typedSoFar), onWrong(expected, got), onDone(typed) }
 */
export class LetterSession {
  constructor(player, text, settings, hooks) {
    Object.assign(this, { player, text, settings, hooks });
    this.pos = 0;
    this.typed = '';
    this.done = false;
    this.paused = false;
    this.nextTimer = null;
  }

  start() {
    this.hooks.onStatus('Listen, then press the key for each character.');
    this.skipSpaces();
    this.hooks.onTyped(this.typed);
    this.playCurrent();
  }

  skipSpaces() {
    while (this.pos < this.text.length && this.text[this.pos] === ' ') {
      this.typed += ' ';
      this.pos++;
    }
  }

  playCurrent() {
    if (this.done || this.paused || this.pos >= this.text.length) return;
    clearTimeout(this.nextTimer);
    this.hooks.onProgress(this.pos / this.text.length);
    this.player.play(this.text[this.pos], this.settings, { onTone: this.hooks.onTone });
  }

  /** Called with an upper-case character the user typed. */
  key(ch) {
    if (this.done || this.paused || this.pos >= this.text.length) return;
    this.player.stop();
    const expected = this.text[this.pos];
    const right = ch === expected;
    if (!right) this.hooks.onWrong(expected, ch);
    // Soft right/wrong sound; the next character waits until it has finished.
    const soundLen = this.settings.feedbackTones
      ? this.player.feedback(right, this.settings.volume, right ? this.settings.rightSound : this.settings.wrongSound)
      : 0;
    this.typed += ch;
    this.pos++;
    const wordEnds = this.text[this.pos] === ' ';
    this.skipSpaces();
    this.hooks.onTyped(this.typed);
    if (this.pos >= this.text.length) return this.finish();
    const t = timing(this.settings.charWpm, this.settings.overallWpm);
    const gap = Math.max(0.15, soundLen ? soundLen + 0.25 : 0, wordEnds ? t.wordGap : t.charGap);
    this.nextTimer = setTimeout(() => this.playCurrent(), gap * 1000);
  }

  repeat() { if (!this.done && !this.paused) this.playCurrent(); }

  togglePause() {
    if (this.done) return;
    this.paused = !this.paused;
    clearTimeout(this.nextTimer);
    if (this.paused) { this.player.stop(); this.hooks.onStatus('Paused.'); }
    else { this.hooks.onStatus('Listen, then press the key for each character.'); this.playCurrent(); }
  }

  finish() {
    if (this.done) return;
    this.done = true;
    clearTimeout(this.nextTimer);
    this.player.stop();
    this.hooks.onProgress(1);
    this.hooks.onDone(this.typed);
  }

  cancel() {
    this.done = true;
    clearTimeout(this.nextTimer);
    this.player.stop();
  }
}
