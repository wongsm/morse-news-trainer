import test from 'node:test';
import assert from 'node:assert/strict';
import { pickItems } from '../public/text.js';
import { hamQso, glossaryFor } from '../public/ham.js';
import { IDIOMS, PROVERBS, QUOTES, SAYINGS, SENTENCES } from '../public/builtin.js';
import { firstDefinition, parseCsv, sayingsFromBook, BLOCKED } from '../scripts/fetch-texts.js';
import { MORSE } from '../public/morse.js';

test('pickItems takes whole items until it has enough words', () => {
  const items = [{ text: 'break the ice' }, { text: 'under the weather' }, { text: 'call it a day' }];
  const r = pickItems(items, 5, 'letters', { rand: () => 0 });
  assert.ok(r.words.length >= 5);
  assert.equal(r.used.length, 2);
  for (const u of r.used) assert.ok(r.text.includes(u.text.toUpperCase()));
});

test('pickItems without shuffle keeps order from a random start', () => {
  const items = ['A B', 'C D', 'E F'].map((text) => ({ text }));
  assert.equal(pickItems(items, 3, 'letters', { rand: () => 0.5, shuffle: false }).text, 'C D E F');
});

test('built-in lists are filled in and only use Morse characters', () => {
  for (const [name, list] of Object.entries({ IDIOMS, PROVERBS, QUOTES, SAYINGS, SENTENCES })) {
    assert.ok(list.length >= 20, name);
    for (const it of list) assert.ok(it.text, name);
  }
  for (const it of [...IDIOMS, ...PROVERBS]) assert.ok(it.meaning, it.text);
  for (const it of QUOTES) assert.ok(it.author, it.text);
});

test('ham contacts use only Morse characters and have glossary entries', () => {
  for (let i = 0; i < 20; i++) {
    const text = hamQso().map((l) => l.text).join(' ');
    for (const c of text.replace(/ /g, '')) assert.ok(MORSE[c], `${c} in ${text}`);
    const terms = glossaryFor(text).map((g) => g.term);
    for (const t of ['CQ', 'DE', 'RST', 'QTH', '73', 'SK']) assert.ok(terms.includes(t), t);
  }
});

test('firstDefinition reads the English entry and skips form-of and vulgar senses', () => {
  const json = { en: [{ partOfSpeech: 'Verb', definitions: [
    { definition: '<i>Alternative form of</i> <a>break the ice</a>' },
    { definition: '<span>(idiomatic)</span> To do something to relieve <b>tension</b>.' },
  ] }] };
  assert.equal(firstDefinition(json), 'To do something to relieve tension');
  assert.equal(firstDefinition({ en: [{ definitions: [{ definition: '(vulgar, slang) Something.' }] }] }), '');
  assert.equal(firstDefinition({}), '');
});

test('parseCsv handles quotes, commas and newlines', () => {
  const rows = parseCsv('Text#,Title,Authors\n1,"Poor Richard, Improved","Franklin, Benjamin"\n2,"Two\nlines",X\n');
  assert.deepEqual(rows[1], ['1', 'Poor Richard, Improved', 'Franklin, Benjamin']);
  assert.equal(rows[2][1], 'Two\nlines');
});

test('sayingsFromBook keeps short sentences from the book body only', () => {
  const raw = 'Header text here.\n*** START OF THE PROJECT GUTENBERG EBOOK X ***\nLost time is never found again. Well done is\nbetter than well said. JANUARY HATH XXXI DAYS. Sun rises 7 26.\n*** END OF THE PROJECT GUTENBERG EBOOK X ***\nLicence text is here today.';
  assert.deepEqual(sayingsFromBook(raw), ['Lost time is never found again.', 'Well done is better than well said.']);
});

test('blocked word list does not catch ordinary words', () => {
  assert.ok(!BLOCKED.test('assume the class will pass'));
  assert.ok(BLOCKED.test('what the shit'));
});
