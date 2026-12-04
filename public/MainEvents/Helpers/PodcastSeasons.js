// Pure helpers to turn a podcast RSS feed into one story pack per season.
// No Electron import here so the logic can be unit tested with `node --test`.

const
  parseInteger = (value) => {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return Math.trunc(value)
    }
    if (typeof value !== 'string' || !/^\s*\d+\s*$/.test(value)) {
      return null
    }
    return parseInt(value, 10)
  },

  parseDate = (value) => {
    const t = Date.parse(value || '')
    return Number.isNaN(t) ? 0 : t
  },

  // Stable identifier of an episode: RSS guid, otherwise its audio url.
  episodeId = (episode) => (typeof episode.guid === 'string' && episode.guid !== '') ? episode.guid : episode.download,

  // Episode number order when every episode has one, otherwise publication date order (oldest first).
  sortEpisodes = (episodes) => {
    const allNumbered = episodes.length > 0 && episodes.every((e) => parseInteger(e.episode) !== null)
    return [...episodes].sort((a, b) => {
      if (allNumbered) {
        const diff = parseInteger(a.episode) - parseInteger(b.episode)
        if (diff !== 0) {
          return diff
        }
      }
      return parseDate(a.created_at) - parseDate(b.created_at)
    })
  },

  // Feeds without <itunes:season> often carry it in the title ("Saison 2 - ...", "Season 3", "S02E05").
  // Used only when no episode has a season tag and every non-bonus title carries one.
  TITLE_SEASON = /(?:\bsaison|\bseason|\bs)\s*0*(\d{1,2})(?=\b|\s*[ée]p|\s*e\d)/i,

  withSeasonsFromTitles = (episodes) => {
    if (episodes.some((e) => parseInteger(e.season) !== null)) {
      return episodes
    }
    const regular = episodes.filter((e) => e.episodeType !== 'bonus')
    if (!regular.length || !regular.every((e) => TITLE_SEASON.test(e.title || ''))) {
      return episodes
    }
    return episodes.map((e) => {
      const m = TITLE_SEASON.exec(e.title || '')
      return m ? {...e, season: m[1]} : e
    })
  },

  /**
   * Groups episodes by season.
   * - feed with seasons: one group per season, bonus / unseasoned episodes in an 'extra' group
   * - feed without seasons: a single group (season null)
   * @returns {{season: number|'extra'|null, episodes: object[]}[]} sorted by season
   */
  groupBySeason = (rawEpisodes) => {
    const
      episodes = withSeasonsFromTitles(rawEpisodes),
      hasSeasons = episodes.some((e) => parseInteger(e.season) !== null)

    if (!hasSeasons) {
      return episodes.length ? [{season: null, episodes: sortEpisodes(episodes)}] : []
    }

    const groups = new Map()
    episodes.forEach((e) => {
      const season = parseInteger(e.season)
      const key = (season === null || e.episodeType === 'bonus') ? 'extra' : season
      if (!groups.has(key)) {
        groups.set(key, [])
      }
      groups.get(key).push(e)
    })

    return [...groups.entries()]
      .sort(([a], [b]) => (a === 'extra' ? Infinity : a) - (b === 'extra' ? Infinity : b))
      .map(([season, list]) => ({season, episodes: sortEpisodes(list)}))
  },

  seasonKey = (storeUrl, season) => storeUrl + '#' + (season === null ? 'all' : season),

  seasonTitle = (storeTitle, season, labels = {}) => {
    if (season === null) {
      return storeTitle
    }
    if (season === 'extra') {
      return storeTitle + ' - ' + (labels.extra || 'Bonus')
    }
    return storeTitle + ' - ' + (labels.season || 'Saison') + ' ' + season
  },

  /**
   * Compares the feed with the packs already built.
   * @param records season-packs.json "packs" object
   * @param localUuids uuids of the packs present on the computer (a deleted pack is rebuilt)
   * @returns plan items with status 'new' | 'update' | 'uptodate'
   */
  planSeasonPacks = (storeUrl, storeTitle, episodes, records = {}, localUuids = null, labels = {}) =>
    groupBySeason(episodes).map(({season, episodes}) => {
      const
        key = seasonKey(storeUrl, season),
        record = records[key] || null,
        ids = episodes.map(episodeId),
        present = record !== null && (localUuids === null || localUuids.includes(record.uuid)),
        newIds = record === null ? ids : ids.filter((id) => !record.ids.includes(id)),
        changed = record !== null && (newIds.length > 0 || ids.length !== record.ids.length)

      return {
        key,
        season,
        title: record ? record.title : seasonTitle(storeTitle, season, labels),
        episodes,
        record: present ? record : null,
        newCount: present ? newIds.length : ids.length,
        status: !present ? 'new' : (changed ? 'update' : 'uptodate')
      }
    }),

  planToBuild = (plan) => plan.filter((p) => p.status !== 'uptodate'),

  /**
   * Audio list understood by Processes/Store/StoreBuild.js for one plan item.
   * The same uuid is reused on update so the pack is replaced and its version bumped.
   */
  buildSeasonAudioList = (planItem, storeInfo, options = {}) => {
    const record = planItem.record
    return {
      id: planItem.key,
      title: planItem.title,
      question: options.question || '',
      audio: planItem.episodes.map((e) => ({
        title: e.title || '',
        image: e.image || storeInfo.cover,
        download: e.download,
        description: e.description || ''
      })),
      category: record ? record.category : (storeInfo.copyright || ''),
      age: record ? record.age : (options.age || 0),
      description: planItem.episodes.map((e) => '- ' + (e.title || '')).join('\n'),
      paginationImages: options.paginationImages === true,
      titleImages: options.titleImages === true,
      image: (planItem.episodes[0] && planItem.episodes[0].image) || storeInfo.cover,
      cover: storeInfo.cover,
      uuid: record ? record.uuid : options.uuid,
      version: record ? (record.version || 0) + 1 : 1,
      update: record !== null
    }
  },

  makeRecord = (storeUrl, planItem, audioList, now = Date.now()) => ({
    storeUrl,
    season: planItem.season,
    title: audioList.title,
    uuid: audioList.uuid,
    version: audioList.version,
    age: audioList.age,
    category: audioList.category,
    ids: planItem.episodes.map(episodeId),
    builtAt: now
  })

export {
  parseInteger,
  episodeId,
  sortEpisodes,
  groupBySeason,
  seasonKey,
  seasonTitle,
  planSeasonPacks,
  planToBuild,
  buildSeasonAudioList,
  makeRecord
}
