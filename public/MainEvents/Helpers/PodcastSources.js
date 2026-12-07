// Podcast sources besides the Telmi selection: Apple Podcasts search and charts (public iTunes API, no key).

const
  // Stores added from the Podcasts tab are flagged; older ones are guessed from their URL (JSON stores vs RSS feeds).
  isPodcastStore = (store) => store.podcast === true ||
    (store.podcast === undefined && store.deletable === true && !/\.json(\?|$)/i.test(store.url || '')),

  toPodcast = (r) => ({
    title: r.collectionName || r.trackName || '',
    author: r.artistName || '',
    rssFeed: r.feedUrl,
    image: r.artworkUrl600 || r.artworkUrl100 || null,
    genre: r.primaryGenreName || '',
    episodes: typeof r.trackCount === 'number' ? r.trackCount : null,
    source: 'apple'
  }),

  appleSearchToPodcasts = (json) => ((json && json.results) || [])
    .filter((r) => typeof r.feedUrl === 'string' && r.feedUrl !== '')
    .map(toPodcast),

  // ids of the chart entries, in chart order
  appleTopToIds = (json) => (((json && json.feed && json.feed.entry) || []))
    .map((e) => e && e.id && e.id.attributes && e.id.attributes['im:id'])
    .filter((id) => typeof id === 'string' && /^\d+$/.test(id)),

  appleLookupToPodcasts = (json, ids) => {
    const byId = new Map(appleSearchToPodcasts(json).map((p, i) => [String(json.results.filter((r) => r.feedUrl)[i].collectionId), p]))
    return ids.map((id) => byId.get(id)).filter((p) => p !== undefined)
  },

  // Apple charts used for "all kids podcasts": Kids & Family, Stories for Kids, Education for Kids (200 each, the most
  // Apple gives). Parenting and pets podcasts of the Kids & Family chart are for adults: left out.
  APPLE_KIDS_CHARTS = [1305, 1520, 1519],
  APPLE_ADULT_GENRES = /parentalit|parenting|animaux|pets/i,

  // charts (lists of ids, chart order) -> ids by interest: best rank in any chart, then present in more charts
  mergeCharts = (charts) => {
    const best = new Map()
    charts.forEach((ids) => ids.forEach((id, rank) => {
      const b = best.get(id) || {id, rank: Infinity, count: 0}
      best.set(id, {id, rank: Math.min(b.rank, rank), count: b.count + 1})
    }))
    return [...best.values()].sort((a, b) => a.rank - b.rank || b.count - a.count).map((b) => b.id)
  },

  isKidsPodcast = (p) => !APPLE_ADULT_GENRES.test(p.genre || '')

export {isPodcastStore, appleSearchToPodcasts, appleTopToIds, appleLookupToPodcasts, APPLE_KIDS_CHARTS, mergeCharts, isKidsPodcast}
