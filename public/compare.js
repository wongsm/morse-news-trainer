// Compare typed text with the real text. Pure module.

export function tidy(s) {
  return String(s).toUpperCase().replace(/\s+/g, ' ').trim();
}

/** Levenshtein alignment. Generic over arrays (characters or words). */
function align(a, b) {
  const n = a.length;
  const m = b.length;
  const w = m + 1;
  const d = new Int32Array((n + 1) * w);
  for (let i = 0; i <= n; i++) d[i * w] = i;
  for (let j = 0; j <= m; j++) d[j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i * w + j] = Math.min(
        d[(i - 1) * w + (j - 1)] + cost,
        d[(i - 1) * w + j] + 1,
        d[i * w + (j - 1)] + 1,
      );
    }
  }
  const ops = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const here = d[i * w + j];
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1] && here === d[(i - 1) * w + (j - 1)]) {
      ops.push({ type: 'match', exp: a[i - 1], got: b[j - 1] }); i--; j--;
    } else if (i > 0 && j > 0 && here === d[(i - 1) * w + (j - 1)] + 1) {
      ops.push({ type: 'sub', exp: a[i - 1], got: b[j - 1] }); i--; j--;
    } else if (i > 0 && here === d[(i - 1) * w + j] + 1) {
      ops.push({ type: 'miss', exp: a[i - 1] }); i--;
    } else {
      ops.push({ type: 'extra', got: b[j - 1] }); j--;
    }
  }
  return ops.reverse();
}

export function alignChars(expected, typed) {
  return align([...tidy(expected)], [...tidy(typed)]);
}

/**
 * Score a round.
 * charAcc: correct non-space characters / non-space characters in the real text.
 * wordAcc: words typed exactly right / words in the real text.
 */
export function score(expected, typed) {
  const exp = tidy(expected);
  const got = tidy(typed);
  const ops = align([...exp], [...got]);

  let correct = 0;
  let total = 0;
  const errors = new Map(); // expected char -> { missed, wrong: Map(got -> count) }
  for (const op of ops) {
    if (op.exp !== undefined && op.exp !== ' ') {
      total++;
      if (op.type === 'match') correct++;
    }
    if ((op.type === 'sub' || op.type === 'miss') && op.exp !== ' ') {
      const e = errors.get(op.exp) || { missed: 0, wrong: new Map() };
      if (op.type === 'miss') e.missed++;
      else e.wrong.set(op.got, (e.wrong.get(op.got) || 0) + 1);
      errors.set(op.exp, e);
    }
  }

  const expWords = exp ? exp.split(' ') : [];
  const gotWords = got ? got.split(' ') : [];
  const wordOps = align(expWords, gotWords);
  const wordsRight = wordOps.filter((o) => o.type === 'match').length;

  const trouble = [...errors.entries()]
    .map(([ch, e]) => {
      const wrongTotal = [...e.wrong.values()].reduce((x, y) => x + y, 0);
      return {
        ch,
        count: e.missed + wrongTotal,
        missed: e.missed,
        wrong: [...e.wrong.entries()].sort((x, y) => y[1] - x[1]).map(([g, c]) => ({ got: g, count: c })),
      };
    })
    .sort((x, y) => y.count - x.count || x.ch.localeCompare(y.ch));

  return {
    ops,
    correct,
    total,
    charAcc: total ? correct / total : 0,
    wordsRight,
    wordTotal: expWords.length,
    wordAcc: expWords.length ? wordsRight / expWords.length : 0,
    trouble,
  };
}
