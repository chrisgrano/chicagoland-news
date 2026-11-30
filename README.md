# Chicagoland local news feed

Powers the news page at sweethomechicagoland.com/news. Every 30 minutes a GitHub Action
reads free local news sources, tags each story with the suburbs and region it's about, and
publishes `news.json` to GitHub Pages. The page on the website reads that file.

## What's here

| Path | What it is |
| --- | --- |
| `embed/news-page.html` | The page itself, matching the version live on /news. Paste it into the Custom Code block there. |
| `config/sources.json` | The news sources. All are free to read, with no paywalls. |
| `config/regions.json` | The 7 regions and the suburbs in each. |
| `config/filters.json` | What's left out (crime, tragedies, blocked words) and which topics rank higher. |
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

**Leave stories out:** in `config/filters.json`, `hideCrime` drops arrests, charges, shootings,
thefts, scams and court cases, and `hideTragedy` drops fatal crashes and deaths. Both are on.
Add words or phrases to `blockWords` to drop any story that contains them.

**Rank topics higher:** `boostHours` in `config/filters.json` moves a topic up the page as if it
were that many hours newer. Openings & closings get a week (168), Development five days (120),
Business two days and Things to do one day. Visitors can switch to "Newest first" in Filters.

**Link to one town's news:** the page reads filters from the URL, for example
`/news#town=Naperville`, `/news#region=fox-valley` or `/news#topic=Schools`.

**What runs the updates:** cron-job.org calls GitHub every 30 minutes to start the
**Update news feed** workflow, using a GitHub token that can only run this repo's workflows.
GitHub's own timer also runs it every 3 hours as a backup. If updates stop, check that the
token hasn't expired (Settings, Developer settings, Fine-grained tokens on GitHub) and that the
job is still enabled on cron-job.org.

Pushing a change to `config/` re-runs the feed right away. You can also run it by hand from the
repository's **Actions** tab (Update news feed, then **Run workflow**).

## Run it locally

```bash
npm ci
npm test
npm run build
```
