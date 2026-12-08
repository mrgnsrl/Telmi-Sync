import {getStoresPath} from './AppPaths.js'
import {requestJson} from './Request.js'
import {readJson, writeJson} from './JsonFiles.js'
import {ageFromText} from './PodcastAgeText.js'

// Age of a podcast pack (was always 0): the age recommended by the parents of podcasts.telmi.fr (Telmi selection),
// otherwise the age written in the podcast description ("dès 6 ans", "pour les 3-6 ans", "7/12 ans"...).

const
  CATALOGUE_URL = 'https://gist.githubusercontent.com/DantSu/75dfd354b587e7e353302834967e48bc/raw/rss-feed.json',
  CACHE_FILE = 'rss-feed-cache.json',
  CACHE_DAYS = 7,

  normalizeUrl = (url) => String(url || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '').toLowerCase(),

  // catalogue of the Telmi selection, kept for a week (the gist is also read by the Podcasts tab)
  saveCatalogue = (catalogue) => {
    try {
      writeJson(getStoresPath(CACHE_FILE), {at: Date.now(), catalogue})
    } catch (e) {
      // without cache: the description is used
    }
  },
  catalogueAges = () => {
    const cache = readJson(getStoresPath(CACHE_FILE), null)
    if (cache === null || !cache.at || Date.now() - cache.at > CACHE_DAYS * 86400000) {
      requestJson(CATALOGUE_URL, {}).then(saveCatalogue).catch(() => null) // ready for the next pack
    }
    const ages = new Map()
    if (cache && cache.catalogue && typeof cache.catalogue === 'object') {
      Object.values(cache.catalogue).flat().forEach((f) => {
        if (f && f.rssFeed && typeof f.recommendedAge === 'number' && f.recommendedAge > 0) {
          ages.set(normalizeUrl(f.rssFeed), Math.round(f.recommendedAge))
        }
      })
    }
    return ages
  },

  podcastAge = (storeUrl, storeInfo) => {
    const known = catalogueAges().get(normalizeUrl(storeUrl))
    if (known !== undefined) {
      return known
    }
    return ageFromText([storeInfo && storeInfo.title, storeInfo && storeInfo.description].join(' ')) || 0
  }

export {podcastAge, saveCatalogue}
