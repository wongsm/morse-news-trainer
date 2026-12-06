// Text clean-up and word selection. Pure module.
import { CHARSETS } from './morse.js';

/** Uppercase, strip accents, straighten quotes and dashes. */
export function normalize(s) {
  return String(s)
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″«»]/g, '"')
    .replace(/[‐-―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/[  -​ ]/g, ' ')
    .toUpperCase();
}

/** Split into words, keep only characters in the chosen set, drop empty words. */
export function cleanWords(s, charset) {
  const allowed = new Set(CHARSETS[charset] || CHARSETS.letters);
  return normalize(s)
    .split(/\s+/)
    .map((w) => [...w].filter((c) => allowed.has(c)).join(''))
    .filter(Boolean);
}

/**
 * Pick `n` consecutive words. Starts in a random article at a random point;
 * if that article runs out, continues with the next ones.
 * articles: [{ title, text, source, link }]
 * Returns { text, words, sources } (sources = articles used, for the credit).
 */
export function pickWords(articles, n, charset, rand = Math.random) {
  const usable = articles
    .map((a) => ({ ...a, words: cleanWords(a.text, charset) }))
    .filter((a) => a.words.length > 0);
  if (!usable.length) return { text: '', words: [], sources: [] };

  const first = Math.floor(rand() * usable.length);
  const out = [];
  const sources = [];
  for (let k = 0; k < usable.length && out.length < n; k++) {
    const a = usable[(first + k) % usable.length];
    let start = 0;
    if (k === 0) start = Math.floor(rand() * Math.max(1, a.words.length - n + 1));
    const take = a.words.slice(start, start + (n - out.length));
    out.push(...take);
    sources.push({ title: a.title, source: a.source, link: a.link });
  }
  return { text: out.join(' '), words: out, sources };
}

/**
 * Pick whole short items (idioms, proverbs, quotes, sentences, ham lines) until
 * there are at least `n` words. Items are never cut in half.
 * shuffle: random order (default); otherwise keep order and start at a random item.
 * Returns { text, words, used, spans } (used = the items chosen, for meanings and credits;
 * spans = where each item starts and ends in the text).
 */
export function pickItems(items, n, charset, { rand = Math.random, shuffle = true } = {}) {
  let pool = items
    .map((it) => ({ ...it, words: cleanWords(it.text, charset) }))
    .filter((it) => it.words.length > 0);
  if (!pool.length) return { text: '', words: [], used: [] };
  if (shuffle) {
    pool = [...pool];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
  } else {
    const start = Math.floor(rand() * pool.length);
    pool = [...pool.slice(start), ...pool.slice(0, start)];
  }
  const out = [];
  const used = [];
  const spans = []; // where each item sits in the text: { start, end, item }
  let pos = 0;
  for (const it of pool) {
    if (out.length >= n) break;
    if (out.length) pos += 1; // the space between items
    const start = pos;
    pos += it.words.join(' ').length;
    out.push(...it.words);
    const { words, ...rest } = it;
    used.push(rest);
    spans.push({ start, end: pos, item: rest });
  }
  return { text: out.join(' '), words: out, used, spans };
}
