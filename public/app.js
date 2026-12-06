// Wires the page together: settings, loading news, running a round, results and history.
import { CHARSETS, CHARSET_LABELS, MORSE, buildSchedule, timing } from './morse.js';
import { pickWords, pickItems } from './text.js';
import { score } from './compare.js';
import { MorsePlayer, ANSWER_SOUNDS } from './audio.js';
import { FreeSession, LetterSession } from './practice.js';
import { FALLBACK_ARTICLES } from './fallback.js';
import { IDIOMS, PROVERBS, QUOTES, SAYINGS, SENTENCES } from './builtin.js';
import { hamQso, glossaryFor, hamMeaning } from './ham.js';

const $ = (sel) => document.querySelector(sel);
const SETTINGS_KEY = 'mnt-settings';
const HISTORY_KEY = 'mnt-history';

const DEFAULTS = {
  charset: 'letters', words: 10, mode: 'letter', charWpm: 15, overallWpm: 5,
  freq: 600, volume: 70, textSource: 'proverbs', feed: 'random', grace: 5, light: true, flashAnswer: true, feedbackTones: true, rightSound: 'c', wrongSound: 'a',
};

// Where the practice text comes from. Downloaded lists live in texts/<id>.json
// (refreshed daily by the GitHub Action); built-in lists are used if they're missing.
const TEXT_SOURCES = {
  news: { label: 'News headlines' },
  idioms: { label: 'Idioms', builtin: IDIOMS, credit: 'Wiktionary', license: 'CC BY-SA 4.0', link: 'https://en.wiktionary.org/wiki/Category:English_idioms' },
  proverbs: { label: 'Proverbs', builtin: PROVERBS, credit: 'Wiktionary', license: 'CC BY-SA 4.0', link: 'https://en.wiktionary.org/wiki/Category:English_proverbs' },
  quotes: { label: 'Famous quotes', builtin: QUOTES, credit: 'ZenQuotes API and Quotable', link: 'https://zenquotes.io/' },
  sentences: { label: 'Everyday sentences', builtin: SENTENCES, credit: 'Tatoeba', license: 'CC BY 2.0 FR', link: 'https://tatoeba.org/' },
  sayings: { label: 'Classic sayings', builtin: SAYINGS, credit: 'Project Gutenberg', license: 'Public domain', link: 'https://www.gutenberg.org/' },
  ham: { label: 'Ham radio contacts (Q-codes and abbreviations)' },
};

const form = $('#settings');
const player = new MorsePlayer();
const state = {
  settings: loadSettings(),
  pool: null, // { kind, articles | items, meta } – text to pick from
  feedNote: '',
  round: null, // { text, kind, sources | used, charset }
  session: null,
};

// ---------- settings ----------
// Fill the answer-sound menus from the sound list.
for (const [kind, name] of [['right', 'rightSound'], ['wrong', 'wrongSound']]) {
  const sel = form.elements[name];
  for (const [id, snd] of Object.entries(ANSWER_SOUNDS[kind])) sel.append(new Option(snd.label, id));
}

function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}
function saveSettings() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings)); }

function fillForm() {
  const s = state.settings;
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'radio') el.checked = el.value === s[el.name];
    else if (el.type === 'checkbox') el.checked = !!s[el.name];
    else el.value = s[el.name];
  }
  updateOutputs();
}

function readForm() {
  const s = { ...state.settings };
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'radio') { if (el.checked) s[el.name] = el.value; }
    else if (el.type === 'checkbox') s[el.name] = el.checked;
    else if (el.type === 'range') s[el.name] = Number(el.value);
    else s[el.name] = el.value;
  }
  return s;
}

function updateOutputs() {
  for (const out of form.querySelectorAll('output[data-for]')) out.textContent = form.elements[out.dataset.for].value;
  const mode = state.settings.mode;
  for (const el of form.querySelectorAll('[data-mode]')) el.hidden = el.dataset.mode !== mode;
  for (const el of form.querySelectorAll('[data-source]')) el.hidden = el.dataset.source !== state.settings.textSource;
  $('#light').classList.toggle('off-setting', !state.settings.light);
}

form.addEventListener('input', (e) => {
  const s = readForm();
  // Overall speed can't be faster than character speed.
  if (e.target.name === 'charWpm' && s.overallWpm > s.charWpm) s.overallWpm = s.charWpm;
  if (e.target.name === 'overallWpm' && s.overallWpm > s.charWpm) s.charWpm = s.overallWpm;
  form.elements.charWpm.value = s.charWpm;
  form.elements.overallWpm.value = s.overallWpm;
  applySettings(s);
});

/** Store new settings and update everything that depends on them. */
function applySettings(s) {
  const prev = state.settings;
  state.settings = s;
  saveSettings();
  updateOutputs();
  showMode();
  if (prev.charset !== s.charset) renderKeypad();
  // If a text is loaded but not started, re-pick it when the character set or length changes.
  if (!state.session && (prev.textSource !== s.textSource || prev.feed !== s.feed) && state.round) {
    state.round = null;
    state.pool = null;
    $('#btn-play').disabled = true;
    setStatus('Text source changed. Press New text to load it.');
  } else if (state.round && !state.session && state.pool && (prev.charset !== s.charset || prev.words !== s.words)) {
    pickRound();
  } else if (state.round && !state.session) {
    showReady();
  }
}

// Sound test buttons: hear the chosen right / wrong sound.
$('#btn-test-right').addEventListener('click', () => player.feedback(true, state.settings.volume / 100, state.settings.rightSound));
$('#btn-test-wrong').addEventListener('click', () => player.feedback(false, state.settings.volume / 100, state.settings.wrongSound));

$('#btn-defaults').addEventListener('click', () => {
  if (state.session) return; // settings are locked during a round
  applySettings({ ...DEFAULTS });
  fillForm();
  const note = $('#defaults-note');
  note.textContent = 'All settings are back to their defaults.';
  clearTimeout(note._t);
  note._t = setTimeout(() => { note.textContent = ''; }, 3000);
});

function setSettingsLocked(locked) {
  for (const el of form.elements) el.disabled = locked;
}

function playerOpts() {
  const s = state.settings;
  return { charWpm: s.charWpm, overallWpm: s.overallWpm, freq: s.freq, volume: s.volume / 100, grace: s.grace };
}

function speedLabel(s = state.settings) {
  return s.overallWpm < s.charWpm ? `${s.charWpm}/${s.overallWpm} WPM` : `${s.charWpm} WPM`;
}

// ---------- news ----------
// News comes from static files in news/ (GitHub Pages, refreshed daily by a GitHub Action).
// If those aren't there, the /api/news function is tried (Vercel or `npm run dev`).
async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `HTTP ${res.status}`);
  return body;
}

let feedSource = null; // 'static' or 'api'
let feedIds = [];

async function loadFeedList() {
  let feeds = [];
  try {
    ({ feeds } = await getJson('news/index.json'));
    feedSource = 'static';
  } catch {
    try { ({ feeds } = await getJson('api/news?list=1')); feedSource = 'api'; } catch { /* offline */ }
  }
  feedIds = feeds.map((f) => f.id);
  const sel = $('#feed-select');
  for (const f of feeds) sel.append(new Option(f.name, f.id));
  sel.value = state.settings.feed;
  if (sel.value !== state.settings.feed) sel.value = 'random';
}

async function loadNews() {
  try {
    await feedListReady;
    if (!feedSource) throw new Error('no news source available');
    let id = state.settings.feed;
    if (feedSource === 'static') {
      if (!feedIds.includes(id)) id = feedIds[Math.floor(Math.random() * feedIds.length)];
      if (!id) throw new Error('no feeds were fetched');
    }
    const body = await getJson(feedSource === 'static' ? `news/${id}.json` : `api/news?feed=${encodeURIComponent(id)}`);
    state.pool = { kind: 'news', articles: body.items.map((i) => ({ title: i.title, text: i.text, link: i.link, source: i.source || body.name })) };
    state.feedNote = '';
  } catch (err) {
    state.pool = { kind: 'news', articles: FALLBACK_ARTICLES };
    state.feedNote = `Couldn't reach the news feed (${err.message}). Using a built-in practice passage.`;
  }
}

const listCache = {}; // downloaded lists, loaded once per visit

async function loadText() {
  let kind = state.settings.textSource;
  if (kind === 'mix') {
    const kinds = Object.keys(TEXT_SOURCES);
    kind = kinds[Math.floor(Math.random() * kinds.length)];
  }
  if (!TEXT_SOURCES[kind]) kind = 'news';
  state.feedNote = '';
  if (kind === 'news') return loadNews();
  if (kind === 'ham') {
    state.pool = { kind, items: [...hamQso(), ...hamQso(), ...hamQso()] };
    return;
  }
  const src = TEXT_SOURCES[kind];
  try {
    if (!listCache[kind]) {
      const body = await getJson(`texts/${kind}.json`);
      if (!body.items?.length) throw new Error('empty list');
      listCache[kind] = body;
    }
    const body = listCache[kind];
    // A short download (e.g. one small book) is topped up with the built-in list.
    const items = body.items.length < 40 ? [...body.items, ...src.builtin] : body.items;
    state.pool = { kind, items, meta: { credit: body.credit, license: body.license, link: body.link } };
  } catch {
    state.pool = { kind, items: src.builtin, meta: { credit: 'built-in list' } };
  }
}

// ---------- round ----------
function setStatus(text) { $('#status').textContent = text; }
function setProgress(f) { $('#progress-bar').style.width = `${Math.round(Math.min(1, f) * 100)}%`; }
function setLight(on) { $('#light').classList.toggle('on', on && state.settings.light); }

function showMode() {
  const letter = state.settings.mode === 'letter';
  $('#free-area').hidden = letter;
  $('#letter-area').hidden = !letter;
}

function pickRound() {
  const s = state.settings;
  const pool = state.pool;
  let picked;
  if (pool.kind === 'news') picked = pickWords(pool.articles, s.words, s.charset);
  else picked = pickItems(pool.items, s.words, s.charset, { shuffle: pool.kind !== 'ham' });
  if (!picked.text) {
    state.round = null;
    setStatus('That text had nothing usable for this character set. Press New text to try another.');
    $('#btn-play').disabled = true;
    return;
  }
  state.round = { text: picked.text, kind: pool.kind, sources: picked.sources, used: picked.used, spans: picked.spans, meta: pool.meta, charset: s.charset };
  showReady();
}

function fmtDuration(sec) {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m} min ${s} s` : `${s} s`;
}

function showReady() {
  const { text } = state.round;
  const s = state.settings;
  const words = text.split(' ').length;
  const dur = buildSchedule(text, timing(s.charWpm, s.overallWpm)).duration;
  const timeNote = s.mode === 'free' ? `, about ${fmtDuration(dur)} at ${speedLabel()}` : ` at ${speedLabel()}`;
  const kindNote = state.settings.textSource === 'mix' ? `${TEXT_SOURCES[state.round.kind].label}. ` : '';
  const hamTip = state.round.kind === 'ham' && state.settings.charset === 'letters' ? ' Tip: choose Letters + numbers to hear call signs and reports in full.' : '';
  setStatus(`${state.feedNote ? state.feedNote + ' ' : ''}${kindNote}Ready: ${words} words, ${text.replace(/ /g, '').length} characters${timeNote}. The text stays hidden until you finish.${hamTip}`);
  $('#btn-play').disabled = false;
  $('#btn-play').textContent = 'Start';
  setProgress(0);
}

async function newText() {
  stopRound();
  $('#results').hidden = true;
  $('#btn-new').disabled = true;
  $('#btn-play').disabled = true;
  setStatus('Loading text…');
  await loadText();
  $('#btn-new').disabled = false;
  pickRound();
}

function startRound() {
  if (!state.round || state.session) return;
  player.unlock(); // inside the click/key handler, as browsers require
  $('#results').hidden = true;
  setSettingsLocked(true);
  $('#settings-card').open = false;
  $('#btn-play').textContent = 'Pause';
  $('#btn-stop').disabled = false;
  $('#btn-check').disabled = false;
  $('#btn-new').disabled = true;
  setProgress(0);

  const settings = { ...playerOpts(), mode: state.settings.mode, feedbackTones: state.settings.feedbackTones, rightSound: state.settings.rightSound, wrongSound: state.settings.wrongSound };
  const hooks = {
    onProgress: setProgress,
    onTone: setLight,
    onStatus: setStatus,
    onDone: (typed) => endRound(typed),
  };
  if (state.settings.mode === 'letter') {
    const flash = $('#letter-flash');
    flash.textContent = '';
    resetLiveMeanings();
    state.session = new LetterSession(player, state.round.text, settings, {
      ...hooks,
      onTyped: (typed) => { renderLetterTyped(typed); showLiveMeanings(typed.length); },
      onWrong: (exp, got) => {
        if (!state.settings.flashAnswer) return;
        flash.textContent = `${got} ✗ — that was ${exp}  (${MORSE[exp] || ''})`;
      },
    });
    setLetterInputsEnabled(true);
    // On a computer, put the cursor in the box. On touch screens, leave the phone's
    // keyboard closed so the on-screen keypad is visible (tap the box to use the keyboard).
    if (!isTouch) $('#letter-input').focus();
  } else {
    state.session = new FreeSession(player, state.round.text, settings, $('#typed'), hooks);
  }
  state.session.start();
}

// ---------- on-screen keypad (letter mode) ----------
const isTouch = window.matchMedia('(pointer: coarse)').matches;
const KEY_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM', ".,?'!/()&:", ';=+-_"$@'];

function renderKeypad() {
  const allowed = new Set(CHARSETS[state.settings.charset] || CHARSETS.letters);
  const pad = $('#keypad');
  pad.replaceChildren();
  for (const row of KEY_ROWS) {
    const keys = [...row].filter((c) => allowed.has(c));
    if (!keys.length) continue;
    const div = el('div', 'row');
    for (const c of keys) {
      const b = el('button', '', c);
      b.type = 'button';
      b.dataset.key = c;
      b.disabled = !(state.session instanceof LetterSession);
      div.append(b);
    }
    pad.append(div);
  }
}

// pointerdown reacts instantly on touch screens; click covers keyboards and screen readers.
let lastPointerKey = 0;
function keypadPress(e) {
  const b = e.target.closest('button[data-key]');
  if (!b || b.disabled || !(state.session instanceof LetterSession)) return;
  if (e.type === 'pointerdown') { e.preventDefault(); lastPointerKey = Date.now(); }
  else if (Date.now() - lastPointerKey < 600) return; // already handled by pointerdown
  state.session.key(b.dataset.key);
}

function setLetterInputsEnabled(on) {
  const inp = $('#letter-input');
  inp.value = '';
  if (!on) inp.blur();
  $('#btn-repeat').disabled = !on;
  for (const b of document.querySelectorAll('#keypad button')) b.disabled = !on;
}

// ---------- meanings shown while keying (letter mode) ----------
let liveShown = new Set();

function resetLiveMeanings() {
  liveShown = new Set();
  const box = $('#live-meanings');
  box.replaceChildren();
  box.hidden = true;
}

function addLiveMeaning(term, meaning, href) {
  const box = $('#live-meanings');
  // A term seen before moves back to the top instead of being listed twice.
  for (const li of box.querySelectorAll('li')) if (li.dataset.term === term) li.remove();
  const li = el('li');
  li.dataset.term = term;
  li.append(href ? link(term, href) : el('b', '', term), el('span', 'meaning', ` — ${meaning}`));
  box.prepend(li);
  box.hidden = false;
}

/** n = how many characters (including spaces) have been keyed so far. */
function showLiveMeanings(n) {
  const round = state.round;
  if (!round) return;
  if (round.kind === 'ham') {
    // Each word, as soon as it has been keyed.
    const words = [...round.text.matchAll(/\S+/g)];
    words.forEach((m, i) => {
      const end = m.index + m[0].length;
      if (end > n || liveShown.has(i)) return;
      liveShown.add(i);
      const meaning = hamMeaning(m[0], i ? words[i - 1][0] : '');
      if (meaning) addLiveMeaning(m[0], meaning);
    });
    return;
  }
  // Idioms, proverbs, quotes, sayings: each one once all of it has been keyed.
  (round.spans || []).forEach((sp, i) => {
    if (sp.end > n || liveShown.has(i)) return;
    liveShown.add(i);
    const it = sp.item;
    const about = it.meaning || (it.author ? `${it.author}${it.book ? `, ${it.book}` : ''}` : it.book ? `from ${it.book}` : '');
    if (about) addLiveMeaning(it.text, about, it.link);
  });
}

function renderLetterTyped(typed) {
  const box = $('#letter-typed');
  const expected = state.round?.text || '';
  box.replaceChildren();
  // Letters keyed in wrongly are shown in red; the right ones stay in the normal colour.
  let run = '';
  for (let i = 0; i < typed.length; i++) {
    if (typed[i] !== ' ' && typed[i] !== expected[i]) {
      if (run) { box.append(run); run = ''; }
      const bad = el('span', 'typed-wrong', typed[i]);
      bad.title = `You keyed ${typed[i]}, it was ${expected[i]}`;
      box.append(bad);
    } else run += typed[i];
  }
  if (run) box.append(run);
  const cur = document.createElement('span');
  cur.className = 'cursor';
  cur.innerHTML = '&nbsp;';
  box.append(cur);
}

function togglePause() {
  const sess = state.session;
  if (!sess) return startRound();
  sess.togglePause();
  $('#btn-play').textContent = sess.paused ? 'Resume' : 'Pause';
}

function resetControls() {
  setSettingsLocked(false);
  setLetterInputsEnabled(false);
  setLight(false);
  $('#btn-stop').disabled = true;
  $('#btn-check').disabled = true;
  $('#btn-new').disabled = false;
  $('#btn-play').textContent = 'Start';
  $('#btn-play').disabled = !state.round;
}

function stopRound() {
  if (!state.session) return;
  state.session.cancel();
  state.session = null;
  resetControls();
  if (state.round) setStatus('Stopped. Press Start to begin this text again, or New text for another.');
  setProgress(0);
}

function endRound(typed) {
  state.session = null;
  resetControls();
  setStatus('Done! See your results below.');
  showResults(typed);
}

// ---------- results ----------
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function showResults(typed) {
  const { text, sources, charset } = state.round;
  const r = score(text, typed);
  const s = state.settings;

  $('#score-char').textContent = `${Math.round(r.charAcc * 100)}%`;
  $('#score-word').textContent = `${Math.round(r.wordAcc * 100)}%`;
  $('#score-speed').textContent = speedLabel();
  $('#score-char').nextElementSibling.textContent = `characters right (${r.correct}/${r.total})`;
  $('#score-word').nextElementSibling.textContent = `words right (${r.wordsRight}/${r.wordTotal})`;

  const box = $('#compare');
  box.replaceChildren();
  const show = (c) => (c === ' ' ? '␣' : c);
  for (const op of r.ops) {
    if (op.type === 'match') {
      box.append(op.exp === ' ' ? el('span', 'sp', ' ') : el('span', 'ok', op.exp));
    } else if (op.type === 'sub') {
      const span = el('span', 'bad', show(op.got));
      span.append(el('sup', '', show(op.exp)));
      span.title = `You typed ${show(op.got)}, it was ${show(op.exp)}`;
      box.append(span);
    } else if (op.type === 'miss') {
      const span = el('span', op.exp === ' ' ? 'sp miss' : 'miss', show(op.exp));
      span.title = 'Missed';
      box.append(span);
    } else {
      const span = el('span', op.got === ' ' ? 'sp extra' : 'extra', show(op.got));
      span.title = 'Extra';
      box.append(span);
    }
  }

  const trouble = $('#trouble');
  trouble.replaceChildren();
  if (r.trouble.length) {
    trouble.append(el('h3', '', 'Characters to practise'));
    const ul = el('ul');
    for (const t of r.trouble.slice(0, 8)) {
      const parts = [];
      if (t.missed) parts.push(`missed ${t.missed}×`);
      for (const w of t.wrong) parts.push(`typed as ${w.got === ' ' ? 'space' : w.got} ${w.count}×`);
      const li = el('li');
      li.append(el('b', '', t.ch), ` (${MORSE[t.ch] || ''}): ${parts.join(', ')}`);
      ul.append(li);
    }
    trouble.append(ul);
  } else if (r.total) {
    trouble.append(el('p', '', 'Perfect copy — try a faster speed!'));
  }

  renderAbout(state.round);

  $('#results').hidden = false;
  $('#results').scrollIntoView({ behavior: 'smooth', block: 'start' });

  addHistory({
    at: Date.now(), mode: s.mode, kind: state.round.kind, charset, words: r.wordTotal,
    charWpm: s.charWpm, overallWpm: s.overallWpm, charAcc: r.charAcc, wordAcc: r.wordAcc,
  });
}

function link(text, href) {
  if (!href) return document.createTextNode(text);
  const a = el('a', '', text);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}

/** Meanings, authors, glossary and source credit shown after a round. */
function renderAbout(round) {
  const box = $('#about');
  const credit = $('#credit');
  box.replaceChildren();
  credit.replaceChildren();

  if (round.kind === 'news') {
    credit.append('Text from: ');
    round.sources.forEach((src, i) => {
      if (i) credit.append('; ');
      credit.append(`${src.source} — `, link(src.title, src.link));
    });
    return;
  }

  const list = el('ul', 'about-list');
  if (round.kind === 'ham') {
    box.append(el('h3', '', 'What the abbreviations mean'));
    for (const g of glossaryFor(round.text)) {
      const li = el('li');
      li.append(el('b', '', g.term), ` — ${g.meaning}`);
      list.append(li);
    }
    box.append(list);
    credit.append('Practice contact made up by the app; call signs are random.');
    return;
  }

  const heading = { idioms: 'What the idioms mean', proverbs: 'What the proverbs mean', quotes: 'Who said it', sayings: 'Where the sayings come from', sentences: 'The sentences' }[round.kind];
  box.append(el('h3', '', heading));
  for (const it of round.used) {
    const li = el('li');
    if (it.meaning) li.append(link(it.text, it.link), el('span', 'meaning', ` — ${it.meaning}`));
    else if (it.author) li.append(`“${it.text}” `, el('span', 'meaning', `— ${it.author}${it.book ? `, ${it.book}` : ''}`));
    else if (it.book) li.append(`“${it.text}” `, el('span', 'meaning', '— from '), link(it.book, it.link));
    else li.append(link(it.text, it.link));
    list.append(li);
  }
  box.append(list);

  const meta = round.meta || {};
  if (meta.credit === 'built-in list' || round.used.every((u) => !u.link && !u.source)) {
    credit.append('Text from the app’s built-in list.');
  } else {
    const fromQuotes = round.kind === 'quotes' ? [...new Set(round.used.map((u) => u.source).filter(Boolean))] : [];
    credit.append('Text from ', link(fromQuotes.length ? fromQuotes.join(' and ') : meta.credit, fromQuotes.includes('ZenQuotes') ? 'https://zenquotes.io/' : meta.link));
    if (meta.license) credit.append(` (${meta.license})`);
    if (fromQuotes.includes('ZenQuotes')) credit.append('. Inspirational quotes provided by ', link('ZenQuotes API', 'https://zenquotes.io/'));
    credit.append('.');
  }
}

// ---------- history ----------
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; }
}
function addHistory(entry) {
  const h = [entry, ...getHistory()].slice(0, 50);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(h));
  renderHistory();
}
function renderHistory() {
  const h = getHistory();
  const tbody = $('#history tbody');
  tbody.replaceChildren();
  for (const e of h) {
    const tr = el('tr');
    const cells = [
      new Date(e.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }),
      `${e.mode === 'letter' ? 'Letter' : 'Free'}${e.kind && e.kind !== 'news' ? ` · ${TEXT_SOURCES[e.kind]?.label.split(' (')[0] || e.kind}` : ''}`,
      CHARSET_LABELS[e.charset] || e.charset,
      e.words,
      speedLabel(e),
      `${Math.round(e.charAcc * 100)}%`,
      `${Math.round(e.wordAcc * 100)}%`,
    ];
    for (const c of cells) tr.append(el('td', '', String(c)));
    tbody.append(tr);
  }
  $('#history').hidden = !h.length;
  $('#history-empty').hidden = !!h.length;
  $('#btn-clear-history').hidden = !h.length;
}

// ---------- events ----------
$('#btn-new').addEventListener('click', newText);
$('#btn-next').addEventListener('click', newText);
$('#btn-play').addEventListener('click', togglePause);
$('#btn-stop').addEventListener('click', stopRound);
$('#btn-check').addEventListener('click', () => state.session?.finish());
$('#btn-again').addEventListener('click', () => { $('#results').hidden = true; showReady(); startRound(); });
$('#btn-clear-history').addEventListener('click', () => {
  if (confirm('Clear all saved results?')) { localStorage.removeItem(HISTORY_KEY); renderHistory(); }
});

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const inTextarea = e.target.id === 'typed';
  if (e.key === 'Escape') { e.preventDefault(); stopRound(); return; }

  const letterRound = state.session instanceof LetterSession;
  if (letterRound) {
    const inInput = e.target.id === 'letter-input';
    if (e.key === 'Enter') { e.preventDefault(); state.session.repeat(); return; }
    if (e.key === ' ') { e.preventDefault(); togglePause(); return; }
    // Typing into the box is handled by its "input" event (works for phone keyboards too).
    if (!inInput && e.key.length === 1) { e.preventDefault(); state.session.key(e.key.toUpperCase()); }
    return;
  }

  if (e.key === ' ' && !inTextarea && !['BUTTON', 'SELECT', 'INPUT', 'SUMMARY'].includes(e.target.tagName)) {
    if (state.session || state.round) { e.preventDefault(); togglePause(); }
  }
});

// Letter-by-letter typing box. Phone keyboards often don't report keys in "keydown",
// so read whatever was entered, then clear the box.
$('#letter-input').addEventListener('input', (e) => {
  const inp = e.target;
  const value = inp.value;
  inp.value = '';
  if (!(state.session instanceof LetterSession)) return;
  for (const ch of value) if (ch.trim()) state.session.key(ch.toUpperCase());
});
$('#btn-repeat').addEventListener('click', () => {
  if (state.session instanceof LetterSession) state.session.repeat();
  if (!isTouch) $('#letter-input').focus();
});
$('#letter-typed').addEventListener('click', () => $('#letter-input').focus());
$('#keypad').addEventListener('pointerdown', keypadPress);
$('#keypad').addEventListener('click', keypadPress);

// ---------- start ----------
fillForm();
showMode();
renderKeypad();
renderHistory();
const feedListReady = loadFeedList();
