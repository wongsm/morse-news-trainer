// Generates realistic amateur radio (ham) Morse exchanges with Q-codes and abbreviations.

export const GLOSSARY = {
  CQ: 'calling any station',
  DE: 'from / this is',
  K: 'over, go ahead',
  KN: 'over, only the station I am talking to',
  SK: 'end of contact',
  AR: 'end of message',
  BK: 'break, back to you',
  R: 'received, understood',
  RST: 'signal report: readability, strength, tone',
  UR: 'your / you are',
  QTH: 'my location is',
  QRZ: 'who is calling me?',
  QSL: 'I confirm receipt',
  QSO: 'a radio contact or conversation',
  QRS: 'send more slowly',
  QRQ: 'send faster',
  QRM: 'interference from other stations',
  QRN: 'static, natural noise',
  QSB: 'your signal is fading',
  QRL: 'is this frequency in use? / I am busy',
  QRP: 'low power',
  QSY: 'change frequency',
  QRT: 'I am stopping transmitting',
  QRV: 'I am ready',
  73: 'best regards',
  GM: 'good morning',
  GA: 'good afternoon',
  GE: 'good evening',
  TNX: 'thanks',
  TU: 'thank you',
  FER: 'for',
  ES: 'and',
  HW: 'how',
  CPY: 'copy',
  FB: 'fine business, excellent',
  OM: 'old man, friendly word for any operator',
  WX: 'weather',
  RIG: 'radio equipment',
  ANT: 'antenna',
  PWR: 'power',
  CUL: 'see you later',
  GL: 'good luck',
  HR: 'here',
  PSE: 'please',
  AGN: 'again',
  RPRT: 'report',
  SRI: 'sorry',
  VY: 'very',
  HPE: 'hope',
  ABT: 'about',
  TEMP: 'temperature',
  NAME: 'my name is',
  OP: 'operator',
  DX: 'distant station',
  NR: 'number',
  FREQ: 'frequency',
};

const pick = (arr, rand) => arr[Math.floor(rand() * arr.length)];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const PREFIXES = ['W', 'K', 'N', 'AA', 'KB', 'VE', 'G', 'M', 'DL', 'F', 'I', 'EA', 'JA', 'VK', 'ZL', '9V', '9M', 'HB', 'PA', 'ON', 'SM', 'OH', 'LA'];
const NAMES = ['BOB', 'JIM', 'ANN', 'TOM', 'SUE', 'KEN', 'MIKE', 'JOE', 'LEE', 'PAT', 'RAY', 'AL', 'ED', 'TIM', 'DAN', 'LIZ', 'MAX', 'SAM', 'ROY', 'AMY'];
const CITIES = ['DENVER', 'LONDON', 'TOKYO', 'PERTH', 'OSLO', 'PARIS', 'BOSTON', 'DALLAS', 'ROME', 'MADRID', 'BERLIN', 'SYDNEY', 'TORONTO', 'DUBLIN', 'SEATTLE', 'MIAMI', 'PENANG', 'AUCKLAND', 'LISBON', 'VIENNA'];
const RST = ['599', '589', '579', '569', '559', '449', '459', '339', '479'];
const RIGS = ['IC7300', 'FT991A', 'K3', 'TS590', 'IC705', 'FT891', 'KX2', 'HOMEBREW'];
const ANTS = ['DIPOLE', 'YAGI', 'VERTICAL', 'EFHW', 'LOOP', 'G5RV', 'LONG WIRE'];
const WX = ['SUNNY', 'CLOUDY', 'RAIN', 'WINDY', 'SNOW', 'FOGGY', 'CLEAR', 'HOT'];
const PWR = ['5', '10', '50', '100', '400'];
const FREQS = ['7030', '7040', '14060', '14050', '3560', '10120', '21060'];

function callsign(rand) {
  let c = pick(PREFIXES, rand) + Math.floor(rand() * 10);
  const n = 1 + Math.floor(rand() * 3);
  for (let i = 0; i < n; i++) c += pick(LETTERS, rand);
  return c;
}

/** One complete contact (QSO), as a list of short transmissions. */
export function hamQso(rand = Math.random) {
  const a = callsign(rand);
  let b = callsign(rand);
  while (b === a) b = callsign(rand);
  const nameA = pick(NAMES, rand);
  let nameB = pick(NAMES, rand);
  while (nameB === nameA) nameB = pick(NAMES, rand);
  const greet = pick(['GM', 'GA', 'GE'], rand);
  const rstA = pick(RST, rand);
  const rstB = pick(RST, rand);
  const extras = [
    'QRL?',
    `PSE QRS ${nameA}`,
    'QSB HR SRI',
    'QRM ES QRN HR',
    `QRP ${pick(['5', '10'], rand)}W HR`,
    `QSY ${pick(FREQS, rand)}?`,
    'PSE AGN',
    'R R FB',
  ];
  const lines = [
    `CQ CQ CQ DE ${a} ${a} K`,
    `${a} DE ${b} ${b} K`,
    `${b} DE ${a} ${greet} OM TNX FER CALL`,
    `UR RST ${rstA} ${rstA}`,
    `NAME ${nameA} ${nameA}`,
    `QTH ${pick(CITIES, rand)}`,
    `HW CPY? ${b} DE ${a} KN`,
    `${a} DE ${b} R R ${greet} ${nameA} TNX FER RPRT`,
    `UR RST ${rstB} ${rstB} NAME ${nameB} QTH ${pick(CITIES, rand)}`,
    `RIG ${pick(RIGS, rand)} PWR ${pick(PWR, rand)}W ANT ${pick(ANTS, rand)}`,
    `WX ${pick(WX, rand)} TEMP ${Math.floor(rand() * 35)}C`,
    `${b} DE ${a} KN`,
    `R TNX FER QSO ${nameB} VY FB`,
    `HPE CUL 73 ES GL ${b} DE ${a} SK`,
    `TU 73 ${a} DE ${b} SK`,
  ];
  // Add one or two Q-code remarks at random points in the contact.
  const count = 1 + Math.floor(rand() * 2);
  for (let i = 0; i < count; i++) {
    const at = 3 + Math.floor(rand() * (lines.length - 4));
    lines.splice(at, 0, pick(extras, rand));
  }
  return lines.map((text) => ({ text }));
}

/** Glossary entries for the abbreviations that appear in a text. */
export function glossaryFor(text) {
  const seen = new Set();
  const out = [];
  for (const word of text.split(/\s+/)) {
    const w = word.replace(/[?]/g, '');
    if (GLOSSARY[w] && !seen.has(w)) { seen.add(w); out.push({ term: w, meaning: GLOSSARY[w] }); }
  }
  return out;
}

const CALLSIGN = /^[A-Z0-9]{1,3}\d[A-Z]{1,4}$/;

/** Meaning of one word of a ham contact ('' if it's an ordinary word). prev = the word before it. */
export function hamMeaning(word, prev = '') {
  const w = word.replace(/\?$/, '');
  if (GLOSSARY[w]) return GLOSSARY[w] + (word.endsWith('?') && w !== 'QRZ' && w !== 'QRL' ? ' (as a question)' : '');
  const rst = w.match(/^([1-5])([1-9])([1-9])$/);
  if (rst && (prev === 'RST' || prev === w)) {
    return `signal report: readability ${rst[1]} of 5, strength ${rst[2]} of 9, tone ${rst[3]} of 9`;
  }
  let m;
  if ((m = w.match(/^(\d+)W$/))) return `${m[1]} watts`;
  if ((m = w.match(/^(\d+)C$/)) && prev === 'TEMP') return `${m[1]} degrees Celsius`;
  if (prev === 'QSY' && /^\d{4,5}$/.test(w)) return `${w} kHz`;
  if (CALLSIGN.test(w) && /[A-Z]/.test(w)) return 'a station\'s call sign';
  if (prev === 'NAME') return 'the operator\'s name';
  if (prev === 'QTH') return 'the station\'s location';
  return '';
}
