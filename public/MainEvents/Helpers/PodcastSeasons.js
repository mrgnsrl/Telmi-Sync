import {CURRENT_PACK_FORMAT} from './PackFormat.js'
// Pure helpers to turn a podcast RSS feed into story packs a child can find his way in.
// No Electron import here so the logic can be unit tested with `node --test`.
//
// Grouping cascade, each step working on what the previous ones left:
//   0. clean      promos and trailers dropped, rebroadcasts ("rediff") kept once, bonus / hors-série set apart
//   1. seasons    <itunes:season> tags or the season written in the titles ("Saison 2", "S03E04", "[S01 - EP02]")
//   2. stories    episodes of the same story: common title stem before a part marker ("Les bêtises 2/4 : ...",
//                 "Le Trésor de Rackham le Rouge - 21/21", "(partie 1/2)", "chapitre 3", "2e partie", "IBRAHIM #6")
//   3. series     common title prefix before a separator ("Petit Lapin - ...") when the feed mixes several series
//   4. periods    last resort for long lists: year, then season of the year (hiver, printemps, été, automne), then month
// A pack is navigated with the console buttons: past MAX_PACK_EPISODES a group is split by period.

const
  MAX_PACK_EPISODES = 60,
  MIN_STORY_EPISODES = 3,
  MIN_SERIES_EPISODES = 3,
  // a prefix shared by nearly every title is the show name, not a series
  MAX_SERIES_SHARE = 0.85,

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

  // lower case, no accents, words separated by single spaces
  normalize = (value) => String(value || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim(),

  slug = (value) => normalize(value).replace(/ /g, '-').substring(0, 60),

  // Stable identifier of an episode: RSS guid, otherwise its audio url.
  episodeId = (episode) => (typeof episode.guid === 'string' && episode.guid !== '') ? episode.guid : episode.download,

  romanToInt = (value) => {
    const map = {i: 1, v: 5, x: 10}
    const chars = String(value).toLowerCase().split('')
    return chars.reduce((acc, c, i) => {
      const v = map[c], next = map[chars[i + 1]] || 0
      return acc + (v < next ? -v : v)
    }, 0)
  },

  ORDINAL_WORDS = {premiere: 1, premier: 1, deuxieme: 2, seconde: 2, second: 2, troisieme: 3, quatrieme: 4, cinquieme: 5, derniere: 99, dernier: 99},

  // ---------------------------------------------------------------- titles

  // Season written in a title: "Saison 2", "(Saison 1)", "[Saison 3]", "Season 4", "S03E05", "S5 E7", "[S01 - EP01]"
  TITLE_SEASON = /(?:\bsaison|\bseason|\bs)\s*0*(\d{1,2})(?=\b|\s*[ée]p|\s*e\d)/i,

  TITLE_EPISODE = /(?:(?<![\p{L}\p{N}])[ée]p(?:isode)?\.?|\bs\d{1,2}\s*e)\s*0*(\d{1,3})\b/iu,

  titleSeason = (e) => {
    const m = TITLE_SEASON.exec(e.title || '')
    return m ? parseInt(m[1], 10) : null
  },

  // Markers placed before the real title: season/episode codes, numbering, rebroadcast flags.
  LEADING_MARKERS = [
    /^\s*[[(]?\s*s\s*\d{1,2}\s*[-–_.:▪•·️ ]*\s*e(?:p(?:isode)?)?\.?\s*\d{1,3}\s*[\])]?\s*[-–—:.,|▪•·️]*\s*/i,
    /^\s*(?:saison|season)\s*\d{1,2}\s*[-–—:.,|▪•·️]+\s*/i,
    /^\s*(?:rediff(?:usion)?|best of|replay|in[ée]dit)\s*[-–—:|▪•·]\s*/i,
    /^\s*#\s*\d{1,4}\s*[-–—:.,|]*\s*/,
    /^\s*(?:[ée]pisode|ep)\.?\s*\d{1,4}\s*[-–—:.,|]+\s*/i,
    /^\s*\d{1,3}\s*[-–—.)]\s+/,
    /^\s*[[(]\s*(?:rediff|rediffusion|best of|bestof)\s*[\])]\s*[-–—:]?\s*/i
  ],

  TRAILING_MARKERS = [
    /\s*[[(]\s*s\s*\d{1,2}\s*[-–—_.:]?\s*(?:e|ep|[ée]pisode)\.?\s*\d{1,3}\s*[\])]\s*$/i,
    /\s*[-–—|]?\s*[[(]?\s*(?:rediff|rediffusion)\s*[\])]?\s*$/i,
    /\s*#\s*best\s*of\s*$/i,
    /\s*[-–—|]\s*$/
  ],

  cleanTitle = (title) => {
    let t = String(title || '')
    LEADING_MARKERS.forEach((r) => {
      t = t.replace(r, '')
    })
    TRAILING_MARKERS.forEach((r) => {
      t = t.replace(r, '')
    })
    return t.replace(/\s{2,}/g, ' ').trim()
  },

  // Part markers of a multi-episode story. Each returns {index, length, part} or null.
  PART_PATTERNS = [
    // "1/4", "(1/4)", "(partie 1/2)", "- 21/21", "· 1/6 ·"
    (t) => {
      const m = /(?:^|[\s\-–—([])E(\d{1,2})\s*\/\s*(\d{1,2})\b/.exec(t) ||
        /[([]?\s*(?:partie|part|[ée]pisode|ep\.?|chapitre|chap\.?|volet|vol\.?)?\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*[)\]]?/i.exec(t)
      if (m === null) {
        return null
      }
      const part = parseInt(m[1], 10), total = parseInt(m[2], 10)
      return (part >= 1 && total >= 2 && total <= 40 && part <= total) ? {index: m.index, length: m[0].length, part} : null
    },
    // "1ère partie", "2e partie", "3ème épisode"
    (t) => {
      const m = /\b(\d{1,2})\s*(?:e|è|ème|eme|ère|ere|re|er|nde|nd)\s+(?:partie|[ée]pisode|chapitre|volet)\b/i.exec(t)
      return m === null ? null : {index: m.index, length: m[0].length, part: parseInt(m[1], 10)}
    },
    // "première partie", "dernière partie"
    (t) => {
      const m = /\b(premi[eè]re?|deuxi[eè]me|seconde?|troisi[eè]me|quatri[eè]me|cinqui[eè]me|derni[eè]re?)\s+partie\b/i.exec(t)
      return m === null ? null : {index: m.index, length: m[0].length, part: ORDINAL_WORDS[normalize(m[1])] || null}
    },
    // "partie 2", "part 2", "chapitre 3", "Épisode 6 :", "volet II", "tome 2" (after a story name)
    (t) => {
      const m = /(?<![\p{L}\p{N}])(?:partie|part|chapitre|chap\.?|[ée]pisode|ep\.?|volet|tome)\s*(\d{1,3}|[ivx]{1,4})(?![\p{L}\p{N}])/iu.exec(t)
      if (m === null) {
        return null
      }
      return {index: m.index, length: m[0].length, part: /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : romanToInt(m[1])}
    },
    // "L'Ile au trésor - E4", "Néolithique E2"
    (t) => {
      const m = /(?:^|[\s\-–—])E\s?(\d{1,3})\b/.exec(t)
      return m === null ? null : {index: m.index, length: m[0].length, part: parseInt(m[1], 10)}
    },
    // "IBRAHIM #6"
    (t) => {
      const m = /\s#\s?(\d{1,3})\s*$/.exec(t)
      return m === null ? null : {index: m.index, length: m[0].length, part: parseInt(m[1], 10)}
    },
    // "(suite)", "suite et fin"
    (t) => {
      const m = /\(\s*suite\s*\)|\bsuite et fin\b/i.exec(t)
      return m === null ? null : {index: m.index, length: m[0].length, part: null}
    }
  ],

  hasPartMarker = (value) => PART_PATTERNS.slice(0, 4).some((pattern) => pattern(value) !== null),

  unquote = (value) => trimSeparators(String(value || '').replace(/["“”«»]/g, '').replace(/\s{2,}/g, ' ')),

  trimSeparators = (value) => String(value || '')
    .replace(/^[\s\-–—:.,|·▪•«»"'()[\]]+/, '')
    .replace(/[\s\-–—:.,|·▪•️«(["']+$/, '')
    .trim(),

  /**
   * Story of an episode read from its title: the text before the part marker.
   * "Les bêtises 2/4 : Le concert à bulles" -> {stem: 'Les bêtises', part: 2, subtitle: 'Le concert à bulles'}
   */
  storyOf = (title) => {
    const cleaned = cleanTitle(title)
    for (const pattern of PART_PATTERNS) {
      const found = pattern(cleaned)
      if (found !== null) {
        const
          stem = trimSeparators(cleaned.substring(0, found.index)),
          subtitle = trimSeparators(cleaned.substring(found.index + found.length))
        if (normalize(stem).length >= 3 && !hasPartMarker(stem)) {
          return {stem: unquote(stem), part: found.part, subtitle}
        }
      }
    }
    return null
  },

  // Prefix before a separator: "Petit Lapin - Petit Lapin au camping" -> "Petit Lapin"
  seriesOf = (title) => {
    const
      cleaned = cleanTitle(title),
      m = /^(.{3,60}?)\s*(?:\s[-–—|]\s|\s?:\s)/.exec(cleaned)
    if (m === null) {
      return null
    }
    const prefix = unquote(m[1]), words = normalize(prefix).split(' ')
    if (prefix.split(/\s+/).length > 6 || normalize(prefix).length < 3 || hasPartMarker(prefix) ||
      words.every((w) => FLAG_WORDS.has(w) || /^\d+$/.test(w)) || MONTH_PREFIX.test(normalize(prefix))) {
      return null
    }
    return prefix
  },

  // Words that flag an episode ("INÉDIT - …", "REDIFF : …", "Histoire enfant - …") rather than name a series
  FLAG_WORDS = new Set([
    'inedit', 'nouveau', 'nouvel', 'nouvelle', 'new', 'exclu', 'exclusif', 'exclusivite', 'rediff', 'rediffusion', 'best', 'of',
    'replay', 'vintage', 'wednesday', 'summer', 'winter', 'break', 'ete', 'hiver', 'extrait', 'bonus', 'reco', 'culture',
    'histoire', 'histoires', 'conte', 'contes', 'enfant', 'enfants', 'pour', 'podcast', 'episode', 'ep', 'audio', 'du', 'soir',
    'le', 'la', 'les', 'de', 'des', 'un', 'une'
  ]),

  MONTH_PREFIX = /^(?:\d{1,2}(?:er)? )?(?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)(?: \d{2,4})?$/,

  // ---------------------------------------------------------------- cleaning

  PROMO_TITLE = /^(?:podcasts? natifs? du|retrouvez (?:tous )?les episodes|decouvrez (?:notre|le) nouveau podcast)|\b(?:bande annonce|teaser|trailer)\b|^extrait\b/,
  BONUS_TITLE = /\b(?:bonus|hors serie|hors series)\b/,
  REDIFF_WORDS = /\b(?:rediff|rediffusion|best ?of)\b/g,

  isPromo = (e) => e.episodeType === 'trailer' || PROMO_TITLE.test(normalize(e.title)),
  isBonus = (e) => e.episodeType === 'bonus' || BONUS_TITLE.test(normalize(e.title)),

  /**
   * Drops promos and keeps a rebroadcast only once (its first publication).
   * Titles too generic to identify a story ("Episode 3") are never merged.
   */
  cleanEpisodes = (episodes) => {
    const kept = new Map(), order = []
    episodes.filter((e) => !isPromo(e)).forEach((e) => {
      const
        key = normalize(e.title).replace(REDIFF_WORDS, ' ').replace(/\s+/g, ' ').trim(),
        generic = key.replace(/\b(?:episode|ep|saison|season|partie|part|\d+)\b/g, '').trim().length < 4,
        id = generic ? 'id:' + episodeId(e) : (e.season || '') + '|' + key
      if (!kept.has(id)) {
        kept.set(id, e)
        order.push(id)
      } else if (parseDate(e.created_at) && parseDate(e.created_at) < parseDate(kept.get(id).created_at)) {
        kept.set(id, e)
      }
    })
    return order.map((id) => kept.get(id))
  },

  // ---------------------------------------------------------------- sorting

  // Story part order, then episode number when every episode has one, then publication date (oldest first).
  sortEpisodes = (episodes) => {
    const allNumbered = episodes.length > 0 && episodes.every((e) => parseInteger(e.episode) !== null)
    return [...episodes].sort((a, b) => {
      if (typeof a.storyPart === 'number' && typeof b.storyPart === 'number' && a.storyPart !== b.storyPart) {
        return a.storyPart - b.storyPart
      }
      if (allNumbered) {
        const diff = parseInteger(a.episode) - parseInteger(b.episode)
        if (diff !== 0) {
          return diff
        }
      }
      return parseDate(a.created_at) - parseDate(b.created_at)
    })
  },

  // Date order, the parts of a same short story kept together in part order.
  sortKeepingStories = (episodes) => {
    const firstDate = new Map()
    episodes.forEach((e) => {
      if (e.storyKey) {
        const d = parseDate(e.created_at)
        firstDate.set(e.storyKey, Math.min(firstDate.has(e.storyKey) ? firstDate.get(e.storyKey) : Infinity, d))
      }
    })
    return [...episodes].sort((a, b) => {
      const
        da = a.storyKey ? firstDate.get(a.storyKey) : parseDate(a.created_at),
        db = b.storyKey ? firstDate.get(b.storyKey) : parseDate(b.created_at)
      if (da !== db) {
        return da - db
      }
      if (a.storyKey && a.storyKey === b.storyKey && typeof a.storyPart === 'number' && typeof b.storyPart === 'number') {
        return a.storyPart - b.storyPart
      }
      return parseDate(a.created_at) - parseDate(b.created_at)
    })
  },

  // ---------------------------------------------------------------- step 1: seasons

  /**
   * Many feeds tag seasons badly (everything in season 1, random tags, no tag) while titles say "[S09 - EP05]".
   * Titles win when at least half of the episodes carry a season in their title and they name more seasons
   * than the tags do. Tags are used when at least half of the episodes carry one and they name 2 seasons or more.
   * @returns episodes with a numeric `seasonNumber` (or null)
   */
  withSeasons = (episodes) => {
    if (!episodes.length) {
      return episodes
    }
    const
      withTitleSeason = episodes.filter((e) => titleSeason(e) !== null),
      titleSeasons = new Set(withTitleSeason.map(titleSeason)),
      tagged = episodes.filter((e) => parseInteger(e.season) !== null),
      tagSeasons = new Set(tagged.map((e) => parseInteger(e.season)))

    if (withTitleSeason.length >= episodes.length * 0.5 && titleSeasons.size > tagSeasons.size) {
      return episodes.map((e) => {
        const
          season = titleSeason(e),
          ep = TITLE_EPISODE.exec(e.title || '')
        return season === null
          ? {...e, seasonNumber: null}
          : {...e, seasonNumber: season, episode: ep ? ep[1] : null, episodeType: 'full'} // titled S/EP: a regular episode
      })
    }
    const useTags = tagSeasons.size >= 2 && tagged.length >= episodes.length * 0.5
    return episodes.map((e) => ({...e, seasonNumber: useTags ? parseInteger(e.season) : null}))
  },

  // ---------------------------------------------------------------- steps 2 and 3: stories and series

  withStories = (episodes) => episodes.map((e) => {
    const story = storyOf(e.title)
    return story === null
      ? e
      : {...e, storyKey: normalize(story.stem), storyStem: story.stem, storyPart: story.part, storySubtitle: story.subtitle}
  }),

  // A part without season goes to the season of the other parts of its story ("Le loup 2/2" with "Le loup 1/2")
  withStorySeasons = (episodes) => {
    const seasonsOf = new Map()
    episodes.forEach((e) => {
      if (e.storyKey && e.seasonNumber !== null) {
        const counts = seasonsOf.get(e.storyKey) || new Map()
        counts.set(e.seasonNumber, (counts.get(e.seasonNumber) || 0) + 1)
        seasonsOf.set(e.storyKey, counts)
      }
    })
    return episodes.map((e) => {
      if (!e.storyKey || e.seasonNumber !== null || !seasonsOf.has(e.storyKey)) {
        return e
      }
      const [season] = [...seasonsOf.get(e.storyKey).entries()].sort(([, a], [, b]) => b - a)[0]
      return {...e, seasonNumber: season}
    })
  },

  bucket = (episodes, keyOf) => {
    const map = new Map()
    episodes.forEach((e) => {
      const k = keyOf(e)
      if (k === null || k === undefined) {
        return
      }
      if (!map.has(k)) {
        map.set(k, [])
      }
      map.get(k).push(e)
    })
    return map
  },

  // label of a story / series group: the stem as written in its oldest episode
  oldestLabel = (episodes, field) => {
    const sorted = [...episodes].sort((a, b) => parseDate(a.created_at) - parseDate(b.created_at))
    return sorted[0][field]
  },

  /**
   * Groups what the seasons left: multi-episode stories, then series sharing a title prefix, then the rest.
   * @returns {{season: string, label: string, episodes: object[]}[]} and the remaining episodes
   */
  storyAndSeriesGroups = (episodes, storeTitle = '') => {
    const
      stories = bucket(episodes, (e) => e.storyKey || null),
      groups = [],
      byKey = new Map(),
      used = new Set(),
      showName = normalize(storeTitle),
      // "OLI - …" in "Une histoire et... Oli": the show name, not a series
      isShowName = (key) => key === showName || (showName !== '' && (' ' + showName + ' ').includes(' ' + key + ' ') && key.length >= 3)

    stories.forEach((list, key) => {
      if (list.length >= MIN_STORY_EPISODES) {
        const group = {season: 'story:' + slug(key), label: oldestLabel(list, 'storyStem'), kind: 'story', episodes: list}
        groups.push(group)
        byKey.set(key, group)
        list.forEach((e) => used.add(e))
      }
    })

    const
      left = episodes.filter((e) => !used.has(e)),
      series = bucket(left, (e) => {
        const prefix = seriesOf(e.title)
        return prefix === null ? null : normalize(prefix)
      })

    series.forEach((list, key) => {
      if (byKey.has(key)) {
        // "Le Cool Club - …" next to "Le Cool Club 2/5 : …": same story
        byKey.get(key).episodes.push(...list)
        list.forEach((e) => used.add(e))
      } else if (list.length >= MIN_SERIES_EPISODES && list.length <= episodes.length * MAX_SERIES_SHARE && !isShowName(key)) {
        groups.push({season: 'series:' + slug(key), label: seriesOf(oldestLabel(list, 'title')), kind: 'series', episodes: list})
        list.forEach((e) => used.add(e))
      }
    })

    groups.forEach((g) => {
      g.episodes = g.kind === 'story' ? sortEpisodes(g.episodes) : sortKeepingStories(g.episodes)
      // a story that is the whole show ("Guillemette" in "Guillemette") needs no name of its own
      if (isShowName(normalize(g.label))) {
        g.label = null
      }
    })

    return {groups, rest: episodes.filter((e) => !used.has(e))}
  },

  /**
   * Groups the episodes of a feed.
   * @returns {{season: number|string|null, label: string|null, kind: string, episodes: object[]}[]}
   *   season: number (real season), 'story:…', 'series:…', 'rest', 'extra', or null when the whole feed is one group
   */
  groupBySeason = (rawEpisodes, storeTitle = '') => {
    const
      episodes = withStorySeasons(withStories(withSeasons(cleanEpisodes(rawEpisodes)))),
      bonus = episodes.filter(isBonus),
      seasoned = episodes.filter((e) => e.seasonNumber !== null && !isBonus(e)),
      others = episodes.filter((e) => e.seasonNumber === null && !isBonus(e)),
      groups = []

    bucket(seasoned, (e) => e.seasonNumber).forEach((list, season) => {
      groups.push({season, label: null, kind: 'season', episodes: sortEpisodes(list)})
    })
    groups.sort((a, b) => a.season - b.season)

    const {groups: storyGroups, rest} = storyAndSeriesGroups(others, storeTitle)
    storyGroups.sort((a, b) => parseDate(a.episodes[0].created_at) - parseDate(b.episodes[0].created_at))
    groups.push(...storyGroups)

    if (rest.length) {
      groups.push({season: groups.length ? 'rest' : null, label: null, kind: groups.length ? 'rest' : 'all', episodes: sortKeepingStories(rest)})
    }
    if (bonus.length) {
      groups.push({season: 'extra', label: null, kind: 'extra', episodes: sortEpisodes(bonus)})
    }
    return groups
  },

  // ---------------------------------------------------------------- step 4: periods

  // Seasons of the year as children learn them: winter starts on December 21st and belongs to the next year,
  // so "Hiver 2026" runs from December 21st 2025 to March 19th 2026.
  YEAR_SEASONS = ['hiver', 'printemps', 'ete', 'automne'],

  // A story is filed under the date of its first part, so both parts of a short story land in the same period
  periodDate = (episode) => episode.periodDate || episode.created_at,

  dateParts = (episode) => {
    const t = parseDate(periodDate(episode))
    if (t === 0) {
      return null
    }
    const
      d = new Date(t),
      month = d.getUTCMonth() + 1,
      day = d.getUTCDate(),
      md = month * 100 + day,
      lateDecember = md >= 1221
    return {
      year: d.getUTCFullYear() + (lateDecember ? 1 : 0),
      month,
      calendarYear: d.getUTCFullYear(),
      season: (lateDecember || md < 320) ? 1 : (md < 621 ? 2 : (md < 923 ? 3 : 4))
    }
  },

  // A month cut by a change of season gives two parts: '2025-06' (up to June 20th) and '2025-06b' (from June 21st)
  SEASON_STARTS = {3: 20, 6: 21, 9: 23, 12: 21},

  monthPart = (e) => {
    const
      t = new Date(parseDate(periodDate(e))),
      month = t.getUTCMonth() + 1,
      late = SEASON_STARTS[month] !== undefined && t.getUTCDate() >= SEASON_STARTS[month]
    return t.getUTCFullYear() + '-' + String(month).padStart(2, '0') + (late ? 'b' : '')
  },

  groupEpisodesBy = (episodes, keyOf) => [...bucket(episodes, keyOf).entries()]
    .sort(([a], [b]) => (a < b ? -1 : (a > b ? 1 : 0))),

  /**
   * Splits a too long group by year, then season of the year, then month. Date based parts stay stable
   * when the feed drops its oldest episodes, and new episodes only change the latest part.
   * @returns {{part: string|null, episodes: object[]}[]} part ids: '2024', '2024-s1' (hiver) … '2024-s4' (automne),
   *   '2024-03' (month, '2024-03b' from the first day of the next season, '2024-03-2' second block of a crowded month),
   *   'undated'
   */
  // the parts of a story are dated by its first part, so they stay together
  withFirstPartDates = (allEpisodes) => {
    const firstPart = new Map()
    allEpisodes.forEach((e) => {
      if (e.storyKey && parseDate(e.created_at) && (!firstPart.has(e.storyKey) || parseDate(e.created_at) < parseDate(firstPart.get(e.storyKey)))) {
        firstPart.set(e.storyKey, e.created_at)
      }
    })
    return allEpisodes.map((e) => (e.storyKey && firstPart.has(e.storyKey)) ? {...e, periodDate: firstPart.get(e.storyKey)} : e)
  },

  // a season of the year still too long: months, then blocks
  pushMonths = (parts, episodes) => groupEpisodesBy(episodes, monthPart).forEach(([month, mEpisodes]) => {
    const sorted = sortKeepingStories(mEpisodes)
    if (sorted.length <= MAX_PACK_EPISODES) {
      return parts.push({part: month, episodes: sorted})
    }
    // more than 2 episodes a day: consecutive blocks
    for (let i = 0; i * MAX_PACK_EPISODES < sorted.length; i++) {
      parts.push({part: month + '-' + (i + 1), episodes: sorted.slice(i * MAX_PACK_EPISODES, (i + 1) * MAX_PACK_EPISODES)})
    }
  }),

  // packs of the remaining episodes: no pack under SMALL_PACK episodes when it can be avoided, and a year is only cut
  // into seasons of the year above YEAR_SPLIT episodes
  SMALL_PACK = 8,
  YEAR_SPLIT = 30,

  /**
   * Episodes that belong to no season, story or series, by date: one pack per year ("Podcast - 2024"), cut into
   * seasons of the year when the year is busy ("Podcast - 2024 - Été"). Quiet years are put together
   * ("Podcast - 2023 à 2025", part id 'span-2023': stable while its first year stays the same).
   */
  splitByPeriod = (allEpisodes) => {
    const parts = []
    let span = []
    const flushSpan = () => {
      if (span.length) {
        parts.push({part: 'span-' + span[0][0], episodes: sortKeepingStories(span.flatMap(([, list]) => list))})
        span = []
      }
    }
    const years = groupEpisodesBy(withFirstPartDates(allEpisodes), (e) => {
      const d = dateParts(e)
      return d === null ? 'undated' : String(d.year)
    })
    years.forEach(([year, episodesOfYear]) => {
      let yearEpisodes = episodesOfYear
      if (year === 'undated') {
        return
      }
      if (yearEpisodes.length < SMALL_PACK) {
        span.push([year, yearEpisodes])
        if (span.reduce((n, [, list]) => n + list.length, 0) >= SMALL_PACK) {
          flushSpan()
        }
        return
      }
      // a few quiet episodes just before a busy year join it rather than make a tiny pack
      if (span.length && span.reduce((n, [, list]) => n + list.length, 0) < SMALL_PACK) {
        yearEpisodes = [...span.flatMap(([, list]) => list), ...yearEpisodes]
        span = []
      }
      flushSpan()
      if (yearEpisodes.length <= YEAR_SPLIT) {
        return parts.push({part: year, episodes: sortKeepingStories(yearEpisodes)})
      }
      groupEpisodesBy(yearEpisodes, (e) => year + '-s' + dateParts(e).season).forEach(([season, sEpisodes]) => {
        if (sEpisodes.length <= MAX_PACK_EPISODES) {
          return parts.push({part: season, episodes: sortKeepingStories(sEpisodes)})
        }
        pushMonths(parts, sEpisodes)
      })
    })
    // a last quiet stretch too small on its own joins the previous span, if any
    if (span.length && parts.length && /^span-/.test(parts[parts.length - 1].part)) {
      const last = parts.pop()
      span = [[last.part.substring(5), last.episodes], ...span]
    }
    flushSpan()
    const undated = years.find(([year]) => year === 'undated')
    if (undated !== undefined) {
      parts.push({part: 'undated', episodes: sortKeepingStories(undated[1])})
    }
    return parts
  },

  // years covered by a 'span-…' part: "2023 à 2025", or "2024" when they are all from the same year
  spanText = (episodes, labels = {}) => {
    const years = episodes.map((e) => dateParts(e)).filter((d) => d !== null).map((d) => d.year)
    if (!years.length) {
      return labels.undated || 'Sans date'
    }
    const first = Math.min(...years), last = Math.max(...years)
    return first === last ? String(first) : first + ' ' + (labels.to || 'à') + ' ' + last
  },

  splitByDate = (allEpisodes) => {
    if (allEpisodes.length <= MAX_PACK_EPISODES) {
      return [{part: null, episodes: allEpisodes}]
    }
    const parts = []
    groupEpisodesBy(withFirstPartDates(allEpisodes), (e) => {
      const d = dateParts(e)
      return d === null ? 'undated' : String(d.year)
    }).forEach(([year, yearEpisodes]) => {
      if (year === 'undated' || yearEpisodes.length <= MAX_PACK_EPISODES) {
        return parts.push({part: year, episodes: sortKeepingStories(yearEpisodes)})
      }
      groupEpisodesBy(yearEpisodes, (e) => year + '-s' + dateParts(e).season).forEach(([season, sEpisodes]) => {
        if (sEpisodes.length <= MAX_PACK_EPISODES) {
          return parts.push({part: season, episodes: sortKeepingStories(sEpisodes)})
        }
        pushMonths(parts, sEpisodes)
      })
    })
    return parts
  },

  // "2025", "2025 - Été", "2025 - Juin 2025": the year first, for the packs of the remaining episodes
  periodLabel = (part, labels = {}) => {
    const s = /^(\d{4})-s(\d)$/.exec(part)
    if (s !== null) {
      return s[1] + ' - ' + (labels.yearSeasons || DEFAULT_YEAR_SEASONS)[parseInt(s[2], 10) - 1]
    }
    const m = /^(\d{4})-(\d{2})(b?)(?:-(\d+))?$/.exec(part)
    if (m === null) {
      return partLabel(part, labels)
    }
    const
      month = (labels.months || DEFAULT_MONTHS)[parseInt(m[2], 10) - 1],
      name = m[3] === 'b' ? (labels.endOf || 'Fin') + ' ' + month : month.charAt(0).toUpperCase() + month.substring(1)
    return m[1] + ' - ' + name + (m[4] === undefined ? '' : ' (' + m[4] + ')')
  },

  DEFAULT_YEAR_SEASONS = ['Hiver', 'Printemps', 'Été', 'Automne'],
  DEFAULT_MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],

  partLabel = (part, labels = {}) => {
    if (part === 'undated') {
      return labels.undated || 'Sans date'
    }
    const s = /^(\d{4})-s(\d)$/.exec(part)
    if (s !== null) {
      return (labels.yearSeasons || DEFAULT_YEAR_SEASONS)[parseInt(s[2], 10) - 1] + ' ' + s[1]
    }
    const m = /^(\d{4})-(\d{2})(b?)(?:-(\d+))?$/.exec(part)
    if (m !== null) {
      const
        month = (labels.months || DEFAULT_MONTHS)[parseInt(m[2], 10) - 1] + ' ' + m[1],
        name = m[3] === 'b' ? (labels.endOf || 'Fin') + ' ' + month : month.charAt(0).toUpperCase() + month.substring(1)
      return m[4] === undefined ? name : name + ' (' + m[4] + ')'
    }
    return part
  },

  spokenPart = (part, labels = {}) => partLabel(part, labels).toLowerCase(),

  // ---------------------------------------------------------------- names

  groupName = (group, labels = {}) => {
    if (group.season === null) {
      return null
    }
    if (typeof group.season === 'number') {
      return (labels.season || 'Saison') + ' ' + group.season
    }
    if (group.season === 'extra') {
      return labels.extra || 'Bonus et hors-séries'
    }
    if (group.season === 'rest') {
      return null // named by its period only: "Podcast - 2025 - Été"
    }
    return group.label || null
  },

  // packs named by their period only (remaining episodes, whole feed): "Podcast - 2025 - Été"
  yearFirst = (group) => group.season === 'rest' || group.season === null,

  seasonKey = (storeUrl, season, part = null) =>
    storeUrl + '#' + (season === null ? 'all' : season) + (part === null ? '' : '#' + part),

  // partText: label already computed for the part (years of a 'span-…' part)
  seasonTitle = (storeTitle, group, labels = {}, part = null, partText = null) =>
    [storeTitle, groupName(group, labels), partText !== null ? partText : (part === null ? null : (yearFirst(group) ? periodLabel(part, labels) : partLabel(part, labels)))]
      .filter((v) => v !== null && v !== '')
      .join(' - '),

  // Text read aloud by the console: no "[S09 - EP05]", "S01E05", "Saison 2 -", "#12", "Ep. 3 :" or "(rediff)" markers,
  // pauses as commas.
  spokenEpisodeTitle = (title) => {
    const spoken = cleanTitle(String(title || '').replace(/\bs\d{1,2}\s*e\d{1,3}\b/ig, ' '))
      .replace(/\s*[-–—|]\s*$/, '')
      .replace(/\s{2,}/g, ' ')
      .trim()
    return spoken === '' ? String(title || '').trim() : spoken
  },

  // In a story pack the story name is already said by the pack title: "Épisode 2, Le concert à bulles"
  spokenStoryEpisode = (episode, labels = {}) => {
    if (typeof episode.storyPart !== 'number' || episode.storyPart >= 99) {
      return episode.storySubtitle ? spokenEpisodeTitle(episode.storySubtitle) : spokenEpisodeTitle(episode.title)
    }
    return [(labels.part || 'Épisode') + ' ' + episode.storyPart, episode.storySubtitle ? spokenEpisodeTitle(episode.storySubtitle) : null]
      .filter((v) => v !== null && v !== '')
      .join(', ')
  },

  // ---- podcast name and season left out of an episode title: the pack (or its folder) already says them

  // letters without accents nor case, and an index from each of them to the original title
  foldedChars = (text) => {
    const chars = [], index = []
    Array.from(String(text || '')).forEach((c, i, all) => {
      const f = c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’‘`´]/g, "'")
      Array.from(f).forEach((x) => {
        chars.push(x)
        index.push(all.slice(0, i).join('').length)
      })
    })
    return {folded: chars.join(''), index}
  },

  // names a podcast goes by in its episode titles: "Les Odyssées - France Inter" → also "Les Odyssées"
  podcastNames = (storeTitle) => {
    const
      full = String(storeTitle || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s{2,}/g, ' ').trim(),
      head = full.split(/\s+[-–—|:]\s+|\s*:\s+/)[0].trim()
    return [...new Set([full, head])]
      .filter((n) => foldedChars(n).folded.replace(/[^a-z0-9]/g, '').length >= 3)
      .sort((a, b) => b.length - a.length)
  },

  // cuts every whole-word occurrence of a name, with the separators around it
  cutName = (title, name) => {
    let t = title
    const target = foldedChars(name).folded
    for (let guard = 0; guard < 5; guard++) {
      const {folded, index} = foldedChars(t), at = folded.indexOf(target)
      if (at === -1) {
        break
      }
      const before = folded[at - 1], after = folded[at + target.length]
      if ((before !== undefined && /[a-z0-9]/.test(before)) || (after !== undefined && /[a-z0-9]/.test(after))) {
        break // inside another word ("Les Odyssées" in "Les Odysséesques"): kept
      }
      const start = index[at], end = at + target.length < index.length ? index[at + target.length] : t.length
      t = t.slice(0, start) + CUT + t.slice(end)
    }
    return t
  },

  CUT = '\u0001', // place of a cut, turned into a separator once the brackets around it are gone

  SEASON_MENTIONS = [
    /\bs(?:aison)?\s*0*\d{1,2}\s*[-–—.:,]?\s*(?:e|ep|épisode|episode)\s*0*\d{1,3}\b/ig, // "S02E03", "S09 - EP01"
    /\(\s*saison\s*\d{1,2}\s*\)/ig,
    /\bsaison\s*\d{1,2}\b/ig,
    /\bs\d{1,2}\b/ig
  ],

  // Title of an episode shown and read aloud inside its pack: without the podcast name, nor the season when the
  // pack is a season ("Les Odyssées - S2E3 - Cléopâtre" → "Cléopâtre").
  // The whole title when nothing would be left.
  shortEpisodeTitle = (title, storeTitle, season = null, labels = {}) => {
    const original = String(title || '').trim()
    let t = original
    podcastNames(storeTitle).forEach((name) => {
      t = cutName(t, name)
    })
    if (typeof season === 'number') {
      // the number of the episode is on its picture ("3/12") and in the order of the pack
      SEASON_MENTIONS.forEach((r) => {
        t = t.replace(r, CUT)
      })
    }
    t = t
      .replace(/[([][\s\u0001|:\-–—,]*[)\]]/g, CUT) // "(Les Odyssées)", "[S09 - EP01]" → nothing
      .replace(/\u0001\s*[!?.…]+/g, CUT) // "Quelle histoire ! - Napoléon": the name's own punctuation
      .replace(/\u0001/g, ' | ')
      .replace(/\(\s*\)|\[\s*\]/g, ' ')
      .replace(/(\s*[|:\-–—,/]\s*){2,}/g, ' | ')
      .replace(/^\s*[|:\-–—,/.]+\s*|\s*[|:\-–—,/]+\s*$/g, '')
      .replace(/\s*\|\s*/g, ', ')
      .replace(/\s{2,}/g, ' ')
      .trim()
    if (!/[\p{L}\p{N}]/u.test(t)) {
      return original
    }
    return t.charAt(0).toUpperCase() + t.slice(1)
  },

  spokenPackTitle = (storeTitle, group, labels = {}, part = null, partText = null) => {
    const
      name = String(storeTitle || '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s{2,}/g, ' ').trim() || storeTitle,
      g = (group !== null && typeof group === 'object') ? group : {season: group, label: null}
    return [name, groupName(g, labels), partText !== null ? partText : (part === null ? null : (yearFirst(g) ? periodLabel(part, labels).replace(/ - /g, ', ').toLowerCase() : spokenPart(part, labels)))]
      .filter((v) => v !== null && v !== '')
      .join(', ')
  },

  // ---------------------------------------------------------------- plan

  /**
   * Compares the feed with the packs already built.
   * @param records season-packs.json "packs" object
   * @param localUuids uuids of the packs present on the computer (a deleted pack is rebuilt)
   * @returns plan items with status 'new' | 'update' | 'uptodate'
   */
  // requireAdsRemoved: "remove podcast ads" is on, the packs built before it are rebuilt (status 'update')
  planSeasonPacks = (storeUrl, storeTitle, episodes, records = {}, localUuids = null, labels = {}, requireAdsRemoved = false) =>
    groupBySeason(episodes, storeTitle).flatMap((group) => (
      group.season === 'rest' || (group.season === null && group.episodes.length > MAX_PACK_EPISODES)
        ? splitByPeriod(group.episodes)
        : splitByDate(group.episodes)
    ).map(({part, episodes}) => {
      const
        key = seasonKey(storeUrl, group.season, part),
        record = records[key] || null,
        ids = episodes.map(episodeId),
        present = record !== null && (localUuids === null || localUuids.includes(record.uuid)),
        newIds = record === null ? ids : ids.filter((id) => !record.ids.includes(id)),
        changed = record !== null && (newIds.length > 0 || ids.length !== record.ids.length || (requireAdsRemoved && record.adsRemoved !== true)),
        partText = typeof part === 'string' && part.startsWith('span-') ? spanText(episodes, labels) : null

      return {
        key,
        season: group.season,
        kind: group.kind,
        label: group.label,
        part,
        partText,
        // a span of years grows with new episodes: its name follows ("2023 à 2026")
        title: record && partText === null ? record.title : seasonTitle(storeTitle, group, labels, part, partText),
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
    const
      record = planItem.record,
      labels = options.labels || {},
      isStory = planItem.kind === 'story',
      podcastName = options.storeTitle || storeInfo.title || '',
      // read aloud inside the podcast folder on the console (season.mp3): "Saison 2", "2025, été" ('' : title.mp3)
      ttsSeason = spokenPackTitle(
        '',
        {season: planItem.season, label: planItem.label || null},
        labels,
        planItem.part === undefined ? null : planItem.part,
        planItem.partText || null
      )
    return {
      id: planItem.key,
      title: planItem.title,
      question: options.question || '',
      ttsTitle: spokenPackTitle(
        options.storeTitle || storeInfo.title || planItem.title,
        {season: planItem.season, label: planItem.label || null},
        labels,
        planItem.part === undefined ? null : planItem.part,
        planItem.partText || null
      ),
      // inside a pack, an episode is named without the podcast nor the season (said by the pack or its folder)
      audio: planItem.episodes.map((e) => ({
        title: shortEpisodeTitle(e.title || '', podcastName, planItem.season, labels),
        ttsTitle: isStory ? spokenStoryEpisode(e, labels) : spokenEpisodeTitle(shortEpisodeTitle(e.title, podcastName, planItem.season, labels)),
        image: e.image || storeInfo.cover,
        download: e.download,
        description: e.description || ''
      })),
      category: record ? record.category : (storeInfo.copyright || ''),
      age: record && record.age > 0 ? record.age : (options.age || 0),
      description: planItem.episodes.map((e) => '- ' + (e.title || '')).join('\n'),
      // one folder per podcast on the console, chapters / episodes played one after the other
      series: podcastName,
      ttsSeason,
      // the podcast folder on the console reads its name (series.mp3)
      ttsSeries: spokenPackTitle(podcastName, null, labels),
      autoNext: isStory || typeof planItem.season === 'number',
      // podcasts mix very loud and very quiet episodes: same loudness on the console (audios/gains.json)
      equalizeLoudness: options.equalizeLoudness !== false,
      // "compact" audio quality: one channel, 96 kb/s, quick encoder (faster, lighter; no stereo with headphones)
      monoAudio: options.monoAudio === true,
      // numbered covers ("3/12") by default: a child who cannot read finds the next episode
      paginationImages: options.paginationImages !== false,
      titleImages: options.titleImages === true,
      image: (planItem.episodes[0] && planItem.episodes[0].image) || storeInfo.cover,
      cover: storeInfo.cover,
      uuid: record ? record.uuid : options.uuid,
      // options.version: a pack of the library taken over (Helpers/ExistingPack.js) gets a higher version
      version: record ? (record.version || 0) + 1 : (Number.isFinite(options.version) ? options.version : 1),
      update: record !== null,
      seasonLabel: seasonShortLabel(planItem),
      packFormat: CURRENT_PACK_FORMAT
    }
  },

  // Short label of a pack inside its podcast folder on the console: "S01", "S04 2023", "2026", "2026 E" (été),
  // "2024·03", "23-26" (span of years), "Bonus"; '' when nothing short says it (a story, a group of episodes)
  seasonShortLabel = (planItem) => {
    const
      part = planItem.part === undefined ? null : planItem.part,
      season = typeof planItem.season === 'number' ? 'S' + String(planItem.season).padStart(2, '0') : null
    let period = null, m
    if (typeof part === 'string') {
      if ((m = /^(\d{4})-s([1-4])$/.exec(part)) !== null) {
        period = m[1] + ' ' + ['H', 'P', 'E', 'A'][parseInt(m[2], 10) - 1]
      } else if ((m = /^(\d{4})-(\d{2})/.exec(part)) !== null) {
        period = m[1] + '·' + m[2]
      } else if (/^\d{4}$/.test(part)) {
        period = part
      } else if (part.startsWith('span-')) {
        const years = String(planItem.partText || '').match(/\d{4}/g) || [part.substring(5)]
        const first = years[0], last = years[years.length - 1]
        period = first === last ? first : first.substring(2) + '-' + last.substring(2)
      }
    }
    if (season !== null) {
      return period === null ? season : season + ' ' + period
    }
    if (period !== null) {
      return period
    }
    return planItem.kind === 'extra' ? 'Bonus' : ''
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
    // built with "remove podcast ads" on: not rebuilt for that again
    ...(audioList.removeAds === true ? {adsRemoved: true} : {}),
    builtAt: now
  })

export {
  MAX_PACK_EPISODES,
  parseInteger,
  normalize,
  episodeId,
  cleanTitle,
  storyOf,
  seriesOf,
  cleanEpisodes,
  sortEpisodes,
  groupBySeason,
  seasonKey,
  seasonTitle,
  splitByDate,
  splitByPeriod,
  partLabel,
  spokenEpisodeTitle,
  spokenStoryEpisode,
  spokenPackTitle,
  shortEpisodeTitle,
  podcastNames,
  planSeasonPacks,
  planToBuild,
  buildSeasonAudioList,
  seasonShortLabel,
  makeRecord
}
