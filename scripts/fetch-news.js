// Fetches every RSS feed and writes static JSON files into public/news/.
// GitHub Pages can't run server code, so a scheduled GitHub Action runs this
// and publishes the files with the site.  Usage: node scripts/fetch-news.js
import { mkdir, writeFile } from 'node:fs/promises';
import { FEEDS, parseFeed } from '../api/news.js';

const outDir = new URL('../public/news/', import.meta.url);
await mkdir(outDir, { recursive: true });

const ok = [];
for (const [id, feed] of Object.entries(FEEDS)) {
  try {
    const res = await fetch(feed.url, {
      headers: { 'User-Agent': 'MorseNewsTrainer/1.0', Accept: 'application/rss+xml, application/xml, text/xml' },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parseFeed(await res.text()).map((i) => ({ ...i, source: feed.name }));
    if (!items.length) throw new Error('no articles');
    await writeFile(new URL(`${id}.json`, outDir), JSON.stringify({ feed: id, name: feed.name, items }));
    ok.push({ id, name: feed.name });
    console.log(`✓ ${feed.name}: ${items.length} articles`);
  } catch (err) {
    console.warn(`✗ ${feed.name}: ${err.message}`);
  }
}
await writeFile(new URL('index.json', outDir), JSON.stringify({ updated: new Date().toISOString(), feeds: ok }));
console.log(`${ok.length}/${Object.keys(FEEDS).length} feeds saved.`);
