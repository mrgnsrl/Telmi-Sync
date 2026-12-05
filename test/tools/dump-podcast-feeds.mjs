// Dev tool: downloads the RSS feeds of the Telmi list (+ Apple kids chart) and stores the fields
// useful to group episodes, so grouping rules can be studied offline.
// Usage: node test/tools/dump-podcast-feeds.mjs rss-feed.json feeds-dump.json
import * as fs from 'fs'

const
  decode = (v) => v
    .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
    .trim(),
  tag = (xml, name) => {
    const m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i').exec(xml)
    return m ? decode(m[1]) : null
  },
  attr = (xml, name, attribute) => {
    const m = new RegExp('<' + name + '\\s[^>]*' + attribute + '="([^"]*)"', 'i').exec(xml)
    return m ? decode(m[1]) : null
  },
  parseFeed = (xml) => {
    const channel = xml.replace(/<item[\s>][\s\S]*<\/item>/gi, '')
    return {
      type: tag(channel, 'itunes:type'),
      channelTitle: tag(channel, 'title'),
      items: [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([item]) => ({
        t: tag(item, 'title') || '',
        s: tag(item, 'itunes:season'),
        sn: attr(item, 'podcast:season', 'name'),
        e: tag(item, 'itunes:episode'),
        et: tag(item, 'itunes:episodeType'),
        d: tag(item, 'pubDate'),
        k: tag(item, 'itunes:keywords'),
        c: [...item.matchAll(/<category[^>]*>([\s\S]*?)<\/category>/gi)].map((m) => decode(m[1])),
        l: tag(item, 'link'),
        de: (tag(item, 'description') || '').substring(0, 160),
        du: tag(item, 'itunes:duration'),
        a: /<enclosure[^>]*url="/i.test(item)
      }))
    }
  },
  fetchText = async (url) => {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 25000)
    try {
      const res = await fetch(url, {signal: ctrl.signal, headers: {'User-Agent': 'TelmiSync feed analysis'}})
      return res.ok ? await res.text() : null
    } catch (e) {
      return null
    } finally {
      clearTimeout(t)
    }
  }

const
  list = Object.values(JSON.parse(fs.readFileSync(process.argv[2]).toString('utf8'))).flat()
    .map((p) => ({title: p.title, rssFeed: p.rssFeed, source: 'telmi'})),
  known = new Set(list.map((p) => p.rssFeed))

// Apple kids & family chart (France) to widen the sample
try {
  const chart = JSON.parse(await fetchText('https://itunes.apple.com/fr/rss/toppodcasts/limit=100/genre=1305/json') || '{}')
  const ids = ((chart.feed || {}).entry || []).map((e) => e.id.attributes['im:id'])
  for (let i = 0; i < ids.length; i += 50) {
    const lookup = JSON.parse(await fetchText('https://itunes.apple.com/lookup?country=fr&id=' + ids.slice(i, i + 50).join(',')) || '{}')
    ;(lookup.results || []).forEach((r) => {
      if (r.feedUrl && !known.has(r.feedUrl)) {
        known.add(r.feedUrl)
        list.push({title: r.collectionName, rssFeed: r.feedUrl, source: 'apple'})
      }
    })
  }
} catch (e) {
  console.log('Apple chart failed: ' + e.message)
}

const dump = []
for (const podcast of list) {
  const xml = await fetchText(podcast.rssFeed)
  if (xml === null) {
    console.log('!! ' + podcast.title)
    continue
  }
  const feed = parseFeed(xml)
  dump.push({...podcast, ...feed})
  console.log('ok ' + podcast.title + ' (' + feed.items.length + ')')
}
fs.writeFileSync(process.argv[3], JSON.stringify(dump))
console.log(dump.length + ' feeds')
