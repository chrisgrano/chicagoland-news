// Fetches every source in config/sources.json, tags stories with suburbs,
// regions and a topic, and writes public/news.json for the website to read.
//
//   PREVIOUS_URL=https://<you>.github.io/chicagoland-news/news.json node scripts/build.mjs
//
// PREVIOUS_URL is optional: when set, stories from the last run are kept, so
// a source that is briefly down doesn't empty its towns.

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import Parser from 'rss-parser';
import { buildMatcher, topicOf, isCrime, isTragedy, isNotAStory, DEFAULT_BOOST } from './match.mjs';

const MAX_AGE_DAYS = 14;
const MAX_ITEMS = 2500;
const CONCURRENCY = 6;
const UA = 'SweetHomeChicagolandNews/1.0 (+https://www.sweethomechicagoland.com/news)';

const root = new URL('..', import.meta.url);
const regions = JSON.parse(await readFile(new URL('config/regions.json', root)));
const filters = { hideCrime: true, hideTragedy: true, blockWords: [], boostHours: DEFAULT_BOOST,
  ...JSON.parse(await readFile(new URL('config/filters.json', root)).catch(() => '{}')) };
const { sources } = JSON.parse(await readFile(new URL('config/sources.json', root)));
const { findTowns, regionOf } = buildMatcher(regions);

const parser = new Parser({
  timeout: 20000,
  headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' },
  customFields: {
    item: [
      ['media:content', 'mediaContent', { keepArray: true }],
      ['media:thumbnail', 'mediaThumbnail'],
      ['content:encoded', 'contentEncoded'],
    ],
  },
});

// ---- helpers --------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };
function decode(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}
function plain(html = '') {
  return decode(String(html).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/The post .{0,300}? appeared first on .{0,120}?\.?\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function clip(s, n = 220) {
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '') + '…';
}
function canonicalUrl(u) {
  try {
    const url = new URL(u);
    url.hash = '';
    for (const k of [...url.searchParams.keys()]) if (/^(utm_|cmp|ref|taid|traffic_source)/i.test(k)) url.searchParams.delete(k);
    return url.toString().replace(/\/$/, '');
  } catch { return u; }
}
const titleKey = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function imageOf(item) {
  const pick = (v) => (typeof v === 'string' ? v : v?.$?.url || v?.url);
  const media = (item.mediaContent || []).find((m) => !m?.$?.medium || m.$.medium === 'image');
  const candidates = [
    pick(media),
    pick(item.mediaThumbnail),
    item.enclosure?.type?.startsWith('image') || /\.(jpe?g|png|webp)(\?|$)/i.test(item.enclosure?.url || '') ? item.enclosure.url : null,
    (item.contentEncoded || item.content || '').match(/<img[^>]+src=["']([^"']+)["']/i)?.[1],
  ];
  const url = candidates.find((u) => u && /^https:\/\//.test(u));
  return url ? decode(url) : null;
}

async function pool(tasks, n) {
  const out = [];
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < tasks.length) { const k = i++; out[k] = await tasks[k](); }
  }));
  return out;
}

// ---- fetch ------------------------------------------------------------------

// Expand Patch into one feed per town; everything else is one feed.
const feeds = [];
for (const s of sources) {
  if (s.enabled === false) continue;
  if (s.patch) {
    for (const [slug, towns] of Object.entries(s.patch)) {
      feeds.push({ source: s, url: `https://patch.com/feeds/illinois/${slug}`, towns });
    }
  } else {
    feeds.push({ source: s, url: s.feed, towns: s.towns || [] });
  }
}

const now = Date.now();
const oldest = now - MAX_AGE_DAYS * 864e5;
const status = {};

async function fetchFeed(f) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      // Fetch with a hard deadline: some sites trickle bytes to cloud
      // servers forever, which a plain idle timeout never catches.
      const res = await fetch(f.url, {
        headers: { 'User-Agent': UA, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8' },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const feed = await parser.parseString(await res.text());
      return { f, items: feed.items || [] };
    } catch (err) {
      if (attempt === 2) { console.warn(`! ${f.source.name} ${f.url}: ${err.message}`); return { f, items: [], error: err.message }; }
      await new Promise((r) => setTimeout(r, 1500));
    }
  }
}

const results = await pool(feeds.map((f) => () => fetchFeed(f)), CONCURRENCY);

// ---- tag ------------------------------------------------------------------

const stories = [];
for (const { f, items, error } of results) {
  const st = (status[f.source.id] ||= { feeds: 0, failed: 0, fetched: 0, kept: 0 });
  st.feeds++;
  if (error) st.failed++;
  for (const it of items) {
    st.fetched++;
    const title = plain(it.title || '');
    const link = it.link || (typeof it.guid === 'string' && it.guid.startsWith('http') ? it.guid : null);
    const date = Date.parse(it.isoDate || it.pubDate || '');
    if (!title || !link || !date || date < oldest || date > now + 864e5) continue;

    const summary = clip(plain(it.contentSnippet || it.summary || it.content || it.contentEncoded || ''));
    const mentioned = findTowns(`${title}. ${summary}`);
    const towns = [...new Set([...f.towns, ...mentioned])];
    let regionIds = [...new Set(towns.map(regionOf).filter(Boolean))];
    if (!regionIds.length && f.source.region) regionIds = [f.source.region];
    // Metro-wide sources: keep only stories that name a suburb.
    if (!regionIds.length) continue;

    stories.push({
      id: '',
      t: title,
      u: canonicalUrl(link),
      s: f.source.id,
      d: new Date(date).toISOString(),
      x: summary,
      img: imageOf(it),
      towns,
      r: regionIds,
      topic: '',
      fresh: true,
      pinned: f.towns.length ? 1 : 0,
      mentioned,
    });
    st.kept++;
  }
}

// ---- merge with last run, dedupe -----------------------------------------

if (process.env.PREVIOUS_URL) {
  try {
    const res = await fetch(process.env.PREVIOUS_URL, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    if (res.ok) {
      const prev = await res.json();
      const known = new Set(sources.filter((s) => s.enabled !== false).map((s) => s.id));
      const kept = (prev.items || []).filter((p) => known.has(p.s) && Date.parse(p.d) >= oldest);
      stories.push(...kept);
      console.log(`Carried over ${kept.length} stories from the last run.`);
    }
  } catch (err) { console.warn(`! Could not read previous news.json: ${err.message}`); }
}

// ---- filter and re-tag (also applies to stories carried over from last run) --

const blocked = (filters.blockWords || []).map((w) => w.toLowerCase()).filter(Boolean);
const dropped = { crime: 0, tragedy: 0, blockWords: 0, digest: 0 };
for (let i = stories.length - 1; i >= 0; i--) {
  const s = stories[i];
  const text = `${s.t}. ${s.x}`;
  let why = null;
  if (isNotAStory(s.t)) why = 'digest';
  else if (filters.hideCrime && isCrime(text)) why = 'crime';
  else if (filters.hideTragedy && isTragedy(text)) why = 'tragedy';
  else if (blocked.some((w) => text.toLowerCase().includes(w))) why = 'blockWords';
  if (why) { dropped[why]++; if (status[s.s] && s.fresh) status[s.s].kept--; stories.splice(i, 1); continue; }
  s.topic = topicOf(s.t, s.x);
  delete s.fresh;
}

stories.sort((a, b) => b.d.localeCompare(a.d));
const byUrl = new Map();
const byTitle = new Map();
const items = [];
for (const s of stories) {
  const dup = byUrl.get(s.u) || byTitle.get(titleKey(s.t));
  if (dup) {
    // Same story twice (re-run, or sister papers sharing it): merge the tags.
    dup.towns = [...new Set([...dup.towns, ...s.towns])];
    dup.r = [...new Set([...dup.r, ...s.r])];
    dup.img ||= s.img;
    dup.pinned = (dup.pinned || 0) + (s.pinned || 0);
    continue;
  }
  byUrl.set(s.u, s);
  byTitle.set(titleKey(s.t), s);
  items.push(s);
}
// A post that shows up in many towns' Patch feeds is a statewide roundup,
// not local news: keep it only for towns it actually names.
for (let i = items.length - 1; i >= 0; i--) {
  const s = items[i];
  if ((s.pinned || 0) >= 4 || s.towns.length > 8) {
    s.towns = s.mentioned || findTowns(`${s.t}. ${s.x}`);
    s.r = [...new Set(s.towns.map(regionOf).filter(Boolean))];
    if (!s.r.length) { items.splice(i, 1); continue; }
  }
  delete s.pinned;
  delete s.mentioned;
}
for (const s of items) s.id = createHash('sha1').update(s.u).digest('hex').slice(0, 12);
items.splice(MAX_ITEMS);

// ---- write ------------------------------------------------------------------

const out = {
  generated: new Date().toISOString(),
  boost: filters.boostHours || {},
  regions: regions.regions.map(({ id, name, towns }) => ({ id, name, towns })),
  sources: sources.filter((s) => s.enabled !== false).map(({ id, name, type, home }) => ({
    id, name, type, home, stories: items.filter((i) => i.s === id).length,
  })),
  items,
};
await mkdir(new URL('public/', root), { recursive: true });
await writeFile(new URL('public/news.json', root), JSON.stringify(out));
await writeFile(new URL('public/index.html', root), '<!doctype html><meta charset="utf-8"><title>Chicagoland news feed</title><p>This site serves <a href="news.json">news.json</a> for sweethomechicagoland.com/news.</p>\n');

console.log(`\n${items.length} stories written to public/news.json (left out: ${dropped.crime} crime, ${dropped.tragedy} tragedy, ${dropped.blockWords} blocked words, ${dropped.digest} digests)\n`);
for (const s of sources) {
  const st = status[s.id];
  if (st) console.log(`${s.name.padEnd(32)} feeds ${String(st.feeds).padStart(2)}  failed ${st.failed}  fetched ${String(st.fetched).padStart(4)}  kept ${st.kept}`);
}
const failedAll = Object.values(status).every((st) => st.failed === st.feeds);
if (failedAll) { console.error('Every source failed; not publishing.'); process.exit(1); }
