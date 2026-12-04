// Serverless function: GET /api/news?feed=<id|random>
// Fetches a public RSS feed and returns plain-text headlines and summaries.
// Browsers can't read most news feeds directly (CORS), so this runs on the server.
// Works as a Vercel Node function and in dev-server.js.

export const FEEDS = {
  'bbc-world': { name: 'BBC News – World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  'bbc-tech': { name: 'BBC News – Technology', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
  'bbc-science': { name: 'BBC News – Science', url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
  npr: { name: 'NPR News', url: 'https://feeds.npr.org/1001/rss.xml' },
  'guardian-world': { name: 'The Guardian – World', url: 'https://www.theguardian.com/world/rss' },
  aljazeera: { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
};

const TTL_MS = 10 * 60 * 1000;
const cache = new Map(); // feed id -> { at, items }

const ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
  ndash: '–', mdash: '—', hellip: '…', pound: '£', euro: '€',
};

export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

function field(block, names) {
  for (const name of names) {
    const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
    if (m) return m[1];
    if (name === 'link') {
      const href = block.match(/<link[^>]*href="([^"]+)"/i); // Atom
      if (href) return href[1];
    }
  }
  return '';
}

export function toText(raw) {
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = decodeEntities(s); // feeds often escape their HTML, so decode before stripping tags
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ');
  s = decodeEntities(s);
  return s.replace(/\s+/g, ' ').trim();
}

/** Parse RSS or Atom XML into [{ title, summary, text, link }]. */
export function parseFeed(xml) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  return blocks
    .map((b) => {
      const title = toText(field(b, ['title']));
      const summary = toText(field(b, ['description', 'summary', 'content']));
      const link = toText(field(b, ['link', 'guid']));
      let text = title;
      if (summary && summary !== title) text += (/[.!?]$/.test(title) ? ' ' : '. ') + summary;
      return { title, summary, text, link };
    })
    .filter((i) => i.title);
}

async function getFeed(id) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.items;
  const res = await fetch(FEEDS[id].url, {
    headers: { 'User-Agent': 'MorseNewsTrainer/1.0', Accept: 'application/rss+xml, application/xml, text/xml' },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
  const items = parseFeed(await res.text()).map((i) => ({ ...i, source: FEEDS[id].name }));
  if (!items.length) throw new Error('Feed had no articles');
  cache.set(id, { at: Date.now(), items });
  return items;
}

function send(res, status, body, cacheSeconds = 0) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheSeconds ? `public, s-maxage=${cacheSeconds}, stale-while-revalidate=3600` : 'no-store');
  res.end(JSON.stringify(body));
}

export default async function handler(req, res) {
  const params = new URL(req.url, 'http://localhost').searchParams;
  if (params.has('list')) {
    return send(res, 200, { feeds: Object.entries(FEEDS).map(([id, f]) => ({ id, name: f.name })) }, 86400);
  }
  let id = params.get('feed') || 'random';
  if (id === 'random') {
    const ids = Object.keys(FEEDS);
    id = ids[Math.floor(Math.random() * ids.length)];
  }
  if (!FEEDS[id]) return send(res, 400, { error: `Unknown feed "${id}"` });
  try {
    const items = await getFeed(id);
    return send(res, 200, { feed: id, name: FEEDS[id].name, items }, 600);
  } catch (err) {
    return send(res, 502, { error: `Could not load ${FEEDS[id].name}: ${err.message}` });
  }
}
