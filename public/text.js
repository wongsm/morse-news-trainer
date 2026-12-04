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
