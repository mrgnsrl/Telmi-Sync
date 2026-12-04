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

  TITLE_EPISODE = /(?:\b[ée]p(?:isode)?\.?|\bs\d{1,2}\s*e)\s*0*(\d{1,3})\b/i,

  titleSeason = (e) => {
    const m = TITLE_SEASON.exec(e.title || '')
    return m ? parseInt(m[1], 10) : null
  },

  /**
   * Many feeds tag seasons badly (everything in season 1, or no tag) while titles say "[S09 - EP05]".
   * Titles win when at least 70 % of the episodes carry a season in their title and
   * they name more seasons than the tags do. The episode number is then read from the title too.
   */
  withSeasonsFromTitles = (episodes) => {
    if (!episodes.length) {
      return episodes
    }
    const
      withTitleSeason = episodes.filter((e) => titleSeason(e) !== null),
      titleSeasons = new Set(withTitleSeason.map(titleSeason)),
      tagSeasons = new Set(episodes.map((e) => parseInteger(e.season)).filter((v) => v !== null))

    if (withTitleSeason.length < episodes.length * 0.7 || titleSeasons.size <= tagSeasons.size) {
      return episodes
    }
    return episodes.map((e) => {
      const
        season = titleSeason(e),
        ep = TITLE_EPISODE.exec(e.title || '')
      return season === null
        ? {...e, season: null, episode: null}
        : {...e, season: String(season), episode: ep ? ep[1] : null, episodeType: 'full'} // titled S/EP: a regular episode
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

  // A pack is navigated with the console buttons: past this size it is split by publication date.
  MAX_PACK_EPISODES = 60,

  dateParts = (episode) => {
    const t = parseDate(episode.created_at)
    if (t === 0) {
      return null
    }
    const d = new Date(t)
    return {year: d.getUTCFullYear(), month: d.getUTCMonth() + 1}
  },

  groupEpisodesBy = (episodes, keyOf) => {
    const map = new Map()
    episodes.forEach((e) => {
      const k = keyOf(e)
      if (!map.has(k)) {
        map.set(k, [])
      }
      map.get(k).push(e)
    })
    return [...map.entries()].sort(([a], [b]) => (a < b ? -1 : (a > b ? 1 : 0)))
  },

  /**
   * Splits a too long season by year, then quarter, then month. Date based parts stay stable
   * when the feed drops its oldest episodes, and new episodes only change the latest part.
   * @returns {{part: string|null, episodes: object[]}[]} part ids: '2024', '2024-q1', '2024-03', 'undated'
   */
  splitByDate = (episodes) => {
    if (episodes.length <= MAX_PACK_EPISODES) {
      return [{part: null, episodes}]
    }
    const parts = []
    groupEpisodesBy(episodes, (e) => {
      const d = dateParts(e)
      return d === null ? 'undated' : String(d.year)
    }).forEach(([year, yearEpisodes]) => {
      if (year === 'undated' || yearEpisodes.length <= MAX_PACK_EPISODES) {
        return parts.push({part: year, episodes: sortEpisodes(yearEpisodes)})
      }
      groupEpisodesBy(yearEpisodes, (e) => year + '-q' + Math.ceil(dateParts(e).month / 3)).forEach(([quarter, qEpisodes]) => {
        if (qEpisodes.length <= MAX_PACK_EPISODES) {
          return parts.push({part: quarter, episodes: sortEpisodes(qEpisodes)})
        }
        groupEpisodesBy(qEpisodes, (e) => year + '-' + String(dateParts(e).month).padStart(2, '0'))
          .forEach(([month, mEpisodes]) => parts.push({part: month, episodes: sortEpisodes(mEpisodes)}))
      })
    })
    return parts
  },

  partLabel = (part, labels = {}) => {
    if (part === 'undated') {
      return labels.undated || 'Sans date'
    }
    const q = /^(\d{4})-q(\d)$/.exec(part)
    if (q !== null) {
      return q[1] + ' ' + (labels.quarter || 'T') + q[2]
    }
    const m = /^(\d{4})-(\d{2})$/.exec(part)
    return m !== null ? m[2] + '/' + m[1] : part
  },

  // Text read aloud by the console: no "[S09 - EP05]", "S01E05", "Saison 2 -" or "Ep. 3 :" markers,
  // no parenthesised subtitle in the podcast name, pauses as commas.
  spokenEpisodeTitle = (title) => {
    const spoken = String(title || '')
      .replace(/[[(]\s*s\s*\d{1,2}\s*[-–—_.:]?\s*(?:e|ep|[ée]pisode)\.?\s*\d{1,3}\s*[\])]/ig, ' ')
      .replace(/\bs\d{1,2}\s*e\d{1,3}\b/ig, ' ')
      .replace(/^\s*(?:saison|season)\s*\d{1,2}\s*[-–—:,.]?\s*/i, '')
      .replace(/^\s*(?:[ée]pisode|ep)\.?\s*\d{1,3}\s*[-–—:,.]\s*/i, '')
      .replace(/\s*[-–—|]\s*$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
    return spoken === '' ? String(title || '').trim() : spoken
  },

  spokenPackTitle = (storeTitle, season, labels = {}, part = null) => {
    const
      name = String(storeTitle || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s{2,}/g, ' ').trim() || storeTitle,
      seasonName = season === null ? null : (season === 'extra' ? (labels.extra || 'Hors saison') : (labels.season || 'Saison') + ' ' + season),
      partName = part === null ? null : spokenPart(part, labels)
    return [name, seasonName, partName].filter((v) => v !== null).join(', ')
  },

  spokenPart = (part, labels = {}) => {
    const q = /^(\d{4})-q(\d)$/.exec(part)
    if (q !== null) {
      return (labels.quarterSpoken || 'trimestre') + ' ' + q[2] + ' ' + q[1]
    }
    const m = /^(\d{4})-(\d{2})$/.exec(part)
    if (m !== null) {
      return (labels.months || ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'])[parseInt(m[2], 10) - 1] + ' ' + m[1]
    }
    return partLabel(part, labels)
  },

  seasonKey = (storeUrl, season, part = null) =>
    storeUrl + '#' + (season === null ? 'all' : season) + (part === null ? '' : '#' + part),

  seasonTitle = (storeTitle, season, labels = {}, part = null) => {
    const
      seasonName = season === null ? null : (season === 'extra' ? (labels.extra || 'Hors saison') : (labels.season || 'Saison') + ' ' + season),
      names = [storeTitle, seasonName, part === null ? null : partLabel(part, labels)].filter((v) => v !== null)
    return names.join(' - ')
  },

  /**
   * Compares the feed with the packs already built.
   * @param records season-packs.json "packs" object
   * @param localUuids uuids of the packs present on the computer (a deleted pack is rebuilt)
   * @returns plan items with status 'new' | 'update' | 'uptodate'
   */
  planSeasonPacks = (storeUrl, storeTitle, episodes, records = {}, localUuids = null, labels = {}) =>
    groupBySeason(episodes).flatMap(({season, episodes}) => splitByDate(episodes).map(({part, episodes}) => {
      const
        key = seasonKey(storeUrl, season, part),
        record = records[key] || null,
        ids = episodes.map(episodeId),
        present = record !== null && (localUuids === null || localUuids.includes(record.uuid)),
        newIds = record === null ? ids : ids.filter((id) => !record.ids.includes(id)),
        changed = record !== null && (newIds.length > 0 || ids.length !== record.ids.length)

      return {
        key,
        season,
        part,
        title: record ? record.title : seasonTitle(storeTitle, season, labels, part),
        episodes,
        record: present ? record : null,
        newCount: present ? newIds.length : ids.length,
        status: !present ? 'new' : (changed ? 'update' : 'uptodate')
      }
    })),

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
      ttsTitle: spokenPackTitle(options.storeTitle || storeInfo.title || planItem.title, planItem.season, options.labels || {}, planItem.part === undefined ? null : planItem.part),
      audio: planItem.episodes.map((e) => ({
        title: e.title || '',
        ttsTitle: spokenEpisodeTitle(e.title),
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
    part: planItem.part === undefined ? null : planItem.part,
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
  splitByDate,
  partLabel,
  spokenEpisodeTitle,
  spokenPackTitle,
  planSeasonPacks,
  planToBuild,
  buildSeasonAudioList,
  makeRecord
}
