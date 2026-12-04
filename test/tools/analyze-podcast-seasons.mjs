// Dev tool: runs the season grouping on every podcast of the Telmi list and prints a report.
// Usage: node test/tools/analyze-podcast-seasons.mjs rss-feed.json [report.json]
import * as fs from 'fs'
import {groupBySeason, planSeasonPacks} from '../../public/MainEvents/Helpers/PodcastSeasons.js'

const
  decode = (v) => v
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .trim(),
  tag = (xml, name) => {
    const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i').exec(xml)
    return m ? decode(m[1]) : null
  },
  parseItems = (xml) => [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([item]) => ({
    title: tag(item, 'title') || '',
    guid: tag(item, 'guid'),
    season: tag(item, 'itunes:season'),
    episode: tag(item, 'itunes:episode'),
    episodeType: tag(item, 'itunes:episodeType') || 'full',
    created_at: tag(item, 'pubDate'),
    download: (/<enclosure[^>]*url="([^"]+)"/i.exec(item) || [])[1] || ''
  })).filter((e) => e.episodeType !== 'trailer' && e.download !== ''),

  fetchText = async (url) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20000)
    try {
      const res = await fetch(url, {signal: ctrl.signal, headers: {'User-Agent': 'TelmiSync season analysis'}})
      return res.ok ? await res.text() : null
    } finally {
      clearTimeout(t)
    }
  }

const
  list = Object.values(JSON.parse(fs.readFileSync(process.argv[2]).toString('utf8'))).flat(),
  report = []

for (const podcast of list) {
  let xml = null
  try {
    xml = await fetchText(podcast.rssFeed)
  } catch (e) {
    xml = null
  }
  if (xml === null) {
    report.push({title: podcast.title, error: 'fetch'})
    console.log('!! ' + podcast.title + ' : fetch failed')
    continue
  }
  const
    episodes = parseItems(xml),
    groups = groupBySeason(episodes),
    plan = planSeasonPacks(podcast.rssFeed, podcast.title, episodes, {}, []),
    tagSeasons = [...new Set(episodes.map((e) => e.season).filter((s) => s))].sort((a, b) => a - b),
    sample = episodes.slice(0, 4).map((e) => e.title)
  report.push({
    title: podcast.title,
    episodes: episodes.length,
    tagSeasons,
    withTag: episodes.filter((e) => e.season).length,
    bonus: episodes.filter((e) => e.episodeType === 'bonus').length,
    groups: groups.map((g) => [g.season, g.episodes.length]),
    sample
  })
  console.log(
    '== ' + podcast.title + ' | ' + episodes.length + ' ep | tags ' + JSON.stringify(tagSeasons) +
    ' (' + episodes.filter((e) => e.season).length + ' tagged) | groups ' +
    groups.map((g) => g.season + ':' + g.episodes.length).join(' ') + ' | ' + plan.length + ' packs, max ' +
    Math.max(...plan.map((p) => p.episodes.length)) + ' ep\n   ' + plan.map((p) => p.title.substring(podcast.title.length + 3) + '(' + p.episodes.length + ')').join(', ').substring(0, 400) +
    '\n   ' + sample.join(' || ')
  )
}

if (process.argv[3]) {
  fs.writeFileSync(process.argv[3], JSON.stringify(report, null, 1))
}
