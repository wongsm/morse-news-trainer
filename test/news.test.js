import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, toText } from '../api/news.js';

test('parses RSS items with CDATA and entities', () => {
  const xml = `<rss><channel><title>Feed</title>
    <item><title><![CDATA[Storm hits coast]]></title>
      <description><![CDATA[<p>Winds of 120 km/h &amp; heavy rain.</p>]]></description>
      <link>https://example.com/a</link></item>
    <item><title>It&#8217;s &quot;done&quot;</title><description>&lt;b&gt;Short&lt;/b&gt; note</description><link>https://example.com/b</link></item>
  </channel></rss>`;
  const items = parseFeed(xml);
  assert.equal(items.length, 2);
  assert.equal(items[0].text, 'Storm hits coast. Winds of 120 km/h & heavy rain.');
  assert.equal(items[0].link, 'https://example.com/a');
  assert.equal(items[1].title, 'It’s "done"');
  assert.equal(items[1].summary, 'Short note');
});

test('parses Atom entries', () => {
  const xml = `<feed><entry><title>Hello</title><link href="https://example.com/x"/><summary>World news</summary></entry></feed>`;
  assert.deepEqual(parseFeed(xml)[0], { title: 'Hello', summary: 'World news', text: 'Hello. World news', link: 'https://example.com/x' });
});

test('toText strips scripts and tags', () => {
  assert.equal(toText('<div>a<script>x()</script> b</div>'), 'a b');
});
