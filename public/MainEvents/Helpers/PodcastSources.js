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
  }

export {isPodcastStore, appleSearchToPodcasts, appleTopToIds, appleLookupToPodcasts}
