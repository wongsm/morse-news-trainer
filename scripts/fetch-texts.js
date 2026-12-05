// Downloads practice texts into public/texts/*.json (run by the GitHub Action).
//   idioms.json     – English idioms + meanings (Wiktionary, CC BY-SA)
//   proverbs.json   – English proverbs + meanings (Wiktionary, CC BY-SA)
//   quotes.json     – quotes (ZenQuotes API, Quotable)
//   sentences.json  – everyday sentences (Tatoeba, CC BY 2.0 FR)
//   sayings.json    – sayings from Benjamin Franklin's Poor Richard (Project Gutenberg, public domain)
// Each source is refreshed at most once a day. If a download fails, the previous
// file is kept; if there is none, the app falls back to its built-in lists.
// The script never fails the build.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { toText } from '../api/news.js';

// Wikimedia and others ask automated tools to say who they are and how to reach them.
const UA = 'MorseNewsTrainer/1.0 (https://github.com/wongsm/morse-news-trainer; Morse code practice app)';
const OUT = new URL('../public/texts/', import.meta.url);
const TODAY = new Date().toISOString().slice(0, 10);
const FORCE = process.argv.includes('--force');

// Words that would be unpleasant in practice text.
export const BLOCKED = /\b(fuck\w*|shit\w*|cunt\w*|bitch\w*|bastard\w*|dick|dicks|cock\w*|pussy|piss\w*|arse\w*|ass|asses|asshole\w*|whore\w*|slut\w*|nigg\w*|fag\w*|retard\w*|rape\w*|porn\w*|sex\w*|tits?|boobs?|wank\w*|bollocks|jizz|cum)\b/i;
const BAD_LABEL = /vulgar|offensive|derogatory|slur|sexual|euphemistic|pejorative|ethnic/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wordCount = (s) => s.trim().split(/\s+/).length;
const plain = (s) => /^[A-Za-z0-9 ,.'"?!;:()&\-]+$/.test(s);

async function get(url, type = 'json', timeoutMs = 20000, tries = 2) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
    if (res.ok) return type === 'json' ? res.json() : res.text();
    // Too many requests / busy: wait as long as the server asks (or back off), then retry.
    if ((res.status === 429 || res.status === 503) && attempt < tries) {
      const wait = Math.min(30, Number(res.headers.get('retry-after')) || 10 * attempt);
      console.warn(`  HTTP ${res.status}, waiting ${wait} s before retrying`);
      await sleep(wait * 1000);
      continue;
    }
    throw new Error(`HTTP ${res.status} for ${url.toString().slice(0, 100)}`);
  }
}

function sample(arr, k) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
}

async function mapLimit(items, limit, fn, pauseMs = 250) {
  const out = [];
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i]); } catch { out[i] = null; }
      await sleep(pauseMs);
    }
  }
  await Promise.all(Array.from({ length: limit }, worker));
  return out;
}

// ---------- Wiktionary ----------
/** Up to ~500 titles from each of a few random starting letters (a handful of polite requests). */
async function categoryTitles(category, starts = 4) {
  const letters = sample([...'ABCDEFGHIJKLMNOPRSTUVW'], starts);
  const titles = new Set();
  for (const letter of letters) {
    try {
      for (const t of await categoryPage(category, letter)) titles.add(t);
    } catch (e) {
      console.warn(`  ${category} from "${letter}": ${e.message}`);
      if (/HTTP (429|403)/.test(e.message)) break; // refused: don't keep asking
    }
    await sleep(1500);
  }
  return [...titles];
}

async function categoryPage(category, letter) {
  const titles = [];
  let cont = '';
  {
    const u = new URL('https://en.wiktionary.org/w/api.php');
    const params = {
      action: 'query', list: 'categorymembers', cmtitle: `Category:${category}`,
      cmlimit: '500', cmnamespace: '0', cmtype: 'page', format: 'json', formatversion: '2',
    };
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    u.searchParams.set('cmstartsortkeyprefix', letter);
    if (cont) u.searchParams.set('cmcontinue', cont);
    const j = await get(u, 'json', 20000, 1);
    titles.push(...(j.query?.categorymembers || []).map((m) => m.title));
  }
  return titles;
}

/** First usable English definition of a term, as plain text ('' if none). */
export function firstDefinition(json) {
  for (const entry of json?.en || []) {
    for (const d of entry.definitions || []) {
      let t = toText(d.definition || '');
      if (!t) continue;
      const labels = (t.match(/^(\([^)]*\)\s*)+/) || [''])[0];
      if (BAD_LABEL.test(labels)) return '';
      t = t.slice(labels.length).trim();
      if (!t || /^(alternative|obsolete|archaic|misspelling|eye dialect|synonym of|abbreviation of|initialism of|clipping of)/i.test(t)) continue;
      if (BLOCKED.test(t)) return '';
      return t.replace(/\s*[.;:]?\s*$/, '');
    }
  }
  return '';
}

async function wiktionary(category, want) {
  const titles = (await categoryTitles(category))
    .filter((t) => plain(t) && !t.includes('/') && wordCount(t) >= 2 && wordCount(t) <= 12 && !BLOCKED.test(t));
  if (!titles.length) throw new Error(`no titles in ${category}`);
  const chosen = sample(titles, Math.round(want * 1.5));
  let failures = 0;
  const defs = await mapLimit(chosen, 2, async (title) => {
    if (failures >= 5) return null; // the server is refusing us: stop early
    let j;
    try {
      j = await get(`https://en.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(title.replace(/ /g, '_'))}`, 'json', 20000, 1);
    } catch (e) {
      if (/HTTP (429|403)/.test(e.message)) failures++;
      throw e;
    }
    failures = 0;
    const meaning = firstDefinition(j);
    return meaning ? { text: title, meaning, link: `https://en.wiktionary.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}` } : null;
  });
  const items = defs.filter(Boolean).slice(0, want);
  console.log(`  ${category}: ${titles.length} titles, ${items.length} with meanings`);
  return items;
}

// ---------- Quotes ----------
async function quotes() {
  const items = [];
  try {
    const z = await get('https://zenquotes.io/api/quotes');
    for (const q of Array.isArray(z) ? z : []) {
      if (q.q && q.a && q.a !== 'zenquotes.io') items.push({ text: q.q.trim(), author: q.a.trim(), source: 'ZenQuotes' });
    }
    console.log(`  ZenQuotes: ${items.length}`);
  } catch (e) { console.warn(`  ZenQuotes failed: ${e.message}`); }
  try {
    const before = items.length;
    const j = await get('https://api.quotable.io/quotes/random?limit=50');
    for (const q of Array.isArray(j) ? j : [j]) {
      if (q?.content && q?.author) items.push({ text: q.content.trim(), author: q.author.trim(), source: 'Quotable' });
    }
    console.log(`  Quotable: ${items.length - before}`);
  } catch (e) { console.warn(`  Quotable failed: ${e.message}`); }
  return items.filter((q) => plain(q.text) && wordCount(q.text) <= 30 && !BLOCKED.test(q.text));
}

// ---------- Tatoeba ----------
function sentences(k = 2000) {
  const url = 'https://downloads.tatoeba.org/exports/per_language/eng/eng_sentences.tsv.bz2';
  return new Promise((resolve, reject) => {
    const child = spawn('sh', ['-c', `curl -sSfL --max-time 300 -A "${UA}" '${url}' | bzcat`]);
    const reservoir = [];
    let seen = 0;
    let rest = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n');
      rest = lines.pop();
      for (const line of lines) {
        const [id, lang, text] = line.split('\t');
        if (lang !== 'eng' || !text) continue;
        const n = wordCount(text);
        if (n < 4 || n > 12 || !plain(text) || BLOCKED.test(text)) continue;
        const item = { text, link: `https://tatoeba.org/en/sentences/show/${id}` };
        seen++;
        if (reservoir.length < k) reservoir.push(item);
        else {
          const j = Math.floor(Math.random() * seen);
          if (j < k) reservoir[j] = item;
        }
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (!reservoir.length) return reject(new Error(`no sentences (exit ${code})`));
      console.log(`  Tatoeba: ${seen} suitable sentences, kept ${reservoir.length}`);
      resolve(reservoir);
    });
  });
}

// ---------- Project Gutenberg ----------
/** Minimal CSV parser (quoted fields, embedded commas and newlines). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

/** Short, saying-like sentences from a Gutenberg plain-text book. */
export function sayingsFromBook(raw) {
  const start = raw.search(/\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG[^\n]*\n/i);
  const end = raw.search(/\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/i);
  let body = raw.slice(start >= 0 ? raw.indexOf('\n', start) : 0, end > 0 ? end : undefined);
  body = body.replace(/_/g, '').replace(/\r/g, '').replace(/-\n/g, '').replace(/\s*\n\s*/g, ' ');
  const out = new Set();
  for (let s of body.split(/(?<=[.!?])\s+/)) {
    s = s.replace(/^["'(\s]+|["')\s]+$/g, '').trim();
    const n = wordCount(s);
    if (n < 4 || n > 16) continue;
    if (!/^[A-Z]/.test(s) || !/[.!?]$/.test(s) || !plain(s) || /\d/.test(s)) continue;
    if (s === s.toUpperCase() || BLOCKED.test(s)) continue;
    out.add(s);
  }
  return [...out];
}

/** "Franklin, Benjamin, 1706-1790" -> "Benjamin Franklin" (first author only). */
export function authorName(field) {
  const first = (field || '').split(';')[0].replace(/\[[^\]]*\]/g, '').trim();
  const parts = first.split(',').map((p) => p.trim()).filter((p) => p && !/\d/.test(p));
  return parts.length >= 2 ? `${parts[1]} ${parts[0]}` : parts[0] || '';
}

/** Gutenberg books of sayings: Franklin's Poor Richard, plus collections of proverbs, maxims and aphorisms. */
export function pickBooks(rows, { maxOthers = 8 } = {}) {
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => head.findIndex((h) => h.startsWith(name));
  const c = { id: col('text#'), type: col('type'), title: col('title'), lang: col('language'), auth: col('authors'), subj: col('subjects') };
  const books = rows.slice(1)
    .filter((r) => r[c.id] && (c.type < 0 || /text/i.test(r[c.type] || '')) && /\ben\b/.test(r[c.lang] || ''))
    .map((r) => ({ id: r[c.id], title: (r[c.title] || '').replace(/\s+/g, ' ').trim(), authors: r[c.auth] || '', subjects: r[c.subj] || '' }));
  const franklin = books.filter((b) => /poor richard|way to wealth/i.test(b.title) && /franklin/i.test(b.authors));
  const collections = books.filter((b) =>
    !franklin.includes(b)
    && /\b(proverbs|maxims|aphorisms|adages|apothegms)\b/i.test(`${b.title} ${b.subjects}`)
    && !/bible|commentar|sermon|hebrew|latin|greek|french|german|spanish|italian|chinese|japanese|arabic/i.test(`${b.title} ${b.subjects}`));
  return [...franklin, ...sample(collections, maxOthers)];
}

async function sayings() {
  const csv = await get('https://www.gutenberg.org/cache/epub/feeds/pg_catalog.csv', 'text', 90000);
  const books = pickBooks(parseCsv(csv));
  if (!books.length) throw new Error('no books of sayings found in the catalog');
  console.log(`  Gutenberg: using ${books.length} books`);
  const items = [];
  for (const b of books) {
    try {
      const text = await get(`https://www.gutenberg.org/cache/epub/${b.id}/pg${b.id}.txt`, 'text', 60000);
      const isFranklin = /franklin/i.test(b.authors);
      // Take a balanced number from each book so one big book doesn't crowd out the rest.
      const found = sample(sayingsFromBook(text), isFranklin ? 200 : 120);
      for (const t of found) {
        items.push({ text: t, author: isFranklin ? 'Benjamin Franklin' : '', book: b.title, link: `https://www.gutenberg.org/ebooks/${b.id}` });
      }
      console.log(`  Gutenberg #${b.id} "${b.title.slice(0, 70)}" (${authorName(b.authors) || 'unknown'}): ${found.length} sayings`);
    } catch (e) { console.warn(`  Gutenberg #${b.id} failed: ${e.message}`); }
    await sleep(1000);
  }
  return items;
}

// ---------- main ----------
const SOURCES = {
  idioms: { run: () => wiktionary('English_idioms', 120), credit: 'Wiktionary', license: 'CC BY-SA 4.0', link: 'https://en.wiktionary.org/wiki/Category:English_idioms' },
  proverbs: { run: () => wiktionary('English_proverbs', 120), credit: 'Wiktionary', license: 'CC BY-SA 4.0', link: 'https://en.wiktionary.org/wiki/Category:English_proverbs' },
  quotes: { run: quotes, credit: 'ZenQuotes API and Quotable', license: '', link: 'https://zenquotes.io/' },
  sentences: { run: () => sentences(2000), credit: 'Tatoeba', license: 'CC BY 2.0 FR', link: 'https://tatoeba.org/' },
  sayings: { run: sayings, credit: 'Project Gutenberg', license: 'Public domain', link: 'https://www.gutenberg.org/' },
};

async function main() {
  await mkdir(OUT, { recursive: true });
  const summary = [];
  for (const [id, src] of Object.entries(SOURCES)) {
    const file = new URL(`${id}.json`, OUT);
    let old = null;
    try { old = JSON.parse(await readFile(file, 'utf8')); } catch { /* none yet */ }
    if (!FORCE && old?.fetched === TODAY && old.items?.length) {
      summary.push(`= ${id}: ${old.items.length} (already fetched today)`);
      continue;
    }
    console.log(`Fetching ${id}…`);
    try {
      const items = await src.run();
      if (!items.length) throw new Error('nothing usable');
      if (old?.items?.length > items.length * 2) throw new Error(`only ${items.length} items today`);
      const { run, ...meta } = src;
      await writeFile(file, JSON.stringify({ id, fetched: TODAY, ...meta, items }));
      summary.push(`✓ ${id}: ${items.length}`);
    } catch (e) {
      summary.push(old ? `✗ ${id}: ${e.message} (keeping ${old.items.length} from ${old.fetched})` : `✗ ${id}: ${e.message} (app will use built-in list)`);
    }
  }
  console.log(summary.join('\n'));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => console.warn(`fetch-texts: ${e.message}`));
}
