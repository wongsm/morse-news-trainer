// Morse code table, character sets and timing.
// Pure module: used by the browser and by the Node tests.

export const MORSE = {
  A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
  I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
  Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
  Y: '-.--', Z: '--..',
  0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
  '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--',
  '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...',
  ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', '_': '..--.-',
  '"': '.-..-.', '$': '...-..-', '@': '.--.-.',
};

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGITS = '0123456789';
const PUNCT = ".,?'!/()&:;=+-_\"$@";

export const CHARSETS = {
  letters: LETTERS,
  alnum: LETTERS + DIGITS,
  all: LETTERS + DIGITS + PUNCT,
};

export const CHARSET_LABELS = {
  letters: 'Letters only',
  alnum: 'Letters + numbers',
  all: 'Letters + numbers + punctuation',
};

/**
 * Timing in seconds, based on the word "PARIS" (50 dot units).
 * If overallWpm < charWpm, Farnsworth spacing stretches the gaps between
 * characters and words (ARRL formula); the characters themselves keep charWpm.
 */
export function timing(charWpm, overallWpm = charWpm) {
  const c = Math.max(1, Number(charWpm));
  const s = Math.min(Math.max(1, Number(overallWpm)), c);
  const dot = 1.2 / c;
  let charGap = 3 * dot;
  let wordGap = 7 * dot;
  if (s < c) {
    const ta = (60 * c - 37.2 * s) / (s * c); // total extra delay per word
    charGap = (3 * ta) / 19;
    wordGap = (7 * ta) / 19;
  }
  return { dot, dash: 3 * dot, intra: dot, charGap, wordGap };
}

/**
 * Turn text into a list of tone intervals and per-character start/end times.
 * Spaces become word gaps. Characters with no Morse code are skipped.
 */
export function buildSchedule(text, t) {
  const tones = [];
  const chars = [];
  let time = 0;
  let prevWasChar = false;
  let wordBreak = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = MORSE[ch];
    if (!code) {
      if (prevWasChar) wordBreak = true;
      chars.push({ index: i, ch, start: time, end: time });
      continue;
    }
    if (prevWasChar) time += wordBreak ? t.wordGap : t.charGap;
    wordBreak = false;
    const start = time;
    for (let k = 0; k < code.length; k++) {
      if (k > 0) time += t.intra;
      const len = code[k] === '.' ? t.dot : t.dash;
      tones.push({ start: time, end: time + len });
      time += len;
    }
    chars.push({ index: i, ch, start, end: time });
    prevWasChar = true;
  }
  return { tones, chars, duration: time };
}
