# Chicagoland local news feed

Powers the news page at sweethomechicagoland.com/news. Every 30 minutes a GitHub Action
reads free local news sources, tags each story with the suburbs and region it's about, and
publishes `news.json` to GitHub Pages. The page on the website reads that file.

## What's here

| Path | What it is |
| --- | --- |
| `embed/news-page.html` | The page itself. Paste it into the Custom Code block on /news. |
| `config/sources.json` | The news sources. All are free to read, with no paywalls. |
| `config/regions.json` | The 7 regions and the suburbs in each. |
| `scripts/build.mjs` | Fetches the sources and writes `public/news.json`. |
| `.github/workflows/update-news.yml` | Runs the build about every 30 minutes and publishes it. |

## Common changes

**Add or remove a town:** edit `config/regions.json`. A story is tagged with a town when its
headline or summary names it. If the town's name is also a common word or another place
(Worth, Justice, Geneva), add it to `strict` so it only matches with local context like
"Worth police" or "suburban Worth".

**Add a source:** add an entry to `config/sources.json` with its RSS feed. Use `towns` when
the outlet covers specific towns (every story gets those towns). Leave it out for metro-wide
outlets: their stories are kept only when they name a suburb. Only add outlets that are free
to read.

**Pause a source:** set `"enabled": false` on it.

**Link to one town's news:** the page reads filters from the URL, for example
`/news#town=Naperville`, `/news#region=fox-valley` or `/news#topic=Schools`.

Pushing a change to `config/` re-runs the feed right away. You can also run it by hand from the
repository's **Actions** tab (Update news feed, then **Run workflow**).

## Run it locally

```bash
npm ci
npm test
npm run build
```
