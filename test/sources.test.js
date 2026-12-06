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

test('authorName and pickBooks choose Franklin plus English collections of sayings', async () => {
  const { authorName, pickBooks } = await import('../scripts/fetch-texts.js');
  assert.equal(authorName('Franklin, Benjamin, 1706-1790'), 'Benjamin Franklin');
  assert.equal(authorName('Hazlitt, William Carew, 1834-1913; Smith, J.'), 'William Carew Hazlitt');
  const rows = [
    ['Text#', 'Type', 'Issued', 'Title', 'Language', 'Authors', 'Subjects'],
    ['1', 'Text', '', 'The Way to Wealth', 'en', 'Franklin, Benjamin', 'Conduct of life'],
    ['2', 'Text', '', 'English Proverbs and Proverbial Phrases', 'en', 'Hazlitt, W. Carew', 'Proverbs, English'],
    ['3', 'Text', '', 'Maxims', 'en', 'La Rochefoucauld', 'Maxims'],
    ['4', 'Text', '', 'The Book of Proverbs', 'en', '', 'Bible. Proverbs -- Commentaries'],
    ['5', 'Text', '', 'Proverbes français', 'fr', '', 'Proverbs, French'],
    ['6', 'Sound', '', 'Proverbs read aloud', 'en', '', 'Proverbs'],
    ['7', 'Text', '', 'A Novel', 'en', 'Someone', 'Fiction'],
  ];
  assert.deepEqual(pickBooks(rows).map((b) => b.id).sort(), ['1', '2', '3']);
});

test('pickItems reports where each item sits in the text', () => {
  const items = [{ text: "Don't look back." }, { text: 'Go on' }];
  const r = pickItems(items, 3, 'letters', { rand: () => 0.99, shuffle: false });
  for (const sp of r.spans) assert.equal(r.text.slice(sp.start, sp.end), sp.item.text.toUpperCase().replace(/[^A-Z ]/g, ''));
});

test('hamMeaning explains abbreviations, reports, call signs and numbers', async () => {
  const { hamMeaning } = await import('../public/ham.js');
  assert.equal(hamMeaning('QTH'), 'my location is');
  assert.match(hamMeaning('579', 'RST'), /readability 5 of 5, strength 7 of 9, tone 9 of 9/);
  assert.equal(hamMeaning('579', '579'), hamMeaning('579', 'RST'));
  assert.equal(hamMeaning('W1ABC'), "a station's call sign");
  assert.equal(hamMeaning('9V1XY'), "a station's call sign");
  assert.equal(hamMeaning('100W', 'PWR'), '100 watts');
  assert.equal(hamMeaning('BOB', 'NAME'), "the operator's name");
  assert.equal(hamMeaning('HELLO'), '');
  assert.match(hamMeaning('CPY?'), /copy \(as a question\)/);
});
