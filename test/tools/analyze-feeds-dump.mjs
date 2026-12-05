// Dev tool: runs the grouping on a dump made by dump-podcast-feeds.mjs (offline) and prints a report.
// Usage: node test/tools/analyze-feeds-dump.mjs feeds-dump.json[.gz] [filter]
import * as fs from 'fs'
import * as zlib from 'zlib'
import {planSeasonPacks} from '../../public/MainEvents/Helpers/PodcastSeasons.js'

const
  raw = fs.readFileSync(process.argv[2]),
  dump = JSON.parse((process.argv[2].endsWith('.gz') ? zlib.gunzipSync(raw) : raw).toString('utf8')),
  filter = process.argv[3] ? process.argv[3].toLowerCase() : null,
  totals = {feeds: 0, episodes: 0, packs: 0, kinds: {}, maxPack: 0, singleGroup: 0}

for (const feed of dump) {
  if (filter && !feed.title.toLowerCase().includes(filter)) {
    continue
  }
  const episodes = feed.items.filter((i) => i.a).map((i, n) => ({
    title: i.t, guid: 'g' + n, season: i.s, episode: i.e, episodeType: i.et || 'full', created_at: i.d, download: 'u' + n
  }))
  if (!episodes.length) {
    continue
  }
  const plan = planSeasonPacks(feed.rssFeed, feed.title, episodes, {}, [])
  totals.feeds++
  totals.episodes += episodes.length
  totals.packs += plan.length
  totals.maxPack = Math.max(totals.maxPack, ...plan.map((p) => p.episodes.length))
  if (plan.length === 1) {
    totals.singleGroup++
  }
  plan.forEach((p) => {
    totals.kinds[p.kind] = (totals.kinds[p.kind] || 0) + 1
  })
  console.log('== ' + feed.title + ' | ' + episodes.length + ' ep -> ' + plan.length + ' packs')
  console.log('   ' + plan.map((p) => '[' + p.kind + '] ' + (p.title.startsWith(feed.title + ' - ') ? p.title.substring(feed.title.length + 3) : p.title) + ' (' + p.episodes.length + ')').join(' | ').substring(0, filter ? 100000 : 700))
}
console.log(JSON.stringify(totals))
