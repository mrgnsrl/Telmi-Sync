import * as fs from 'fs'
import {requestJson} from './Request.js'
import {getStoresPath} from './AppPaths.js'
import {ZONES, dayOf, toRanges} from './SchoolHolidaysRanges.js'

// French school holidays (official calendar, data.education.gouv.fr), for the weekend / holiday schedules
// of Telmi OS: Saves/.holidays = [["YYYY-MM-DD", "YYYY-MM-DD"], ...], first and last day off.

const
  CACHE_DAYS = 7,
  API = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records',

  cacheFile = (zone) => getStoresPath('school-holidays-' + zone.replace(/\W+/g, '-').toLowerCase() + '.json'),

  // Holidays of a zone, from the network at most once a week (the cache keeps working offline).
  getHolidays = async (zone) => {
    if (!ZONES.includes(zone)) {
      return null
    }
    const file = cacheFile(zone)
    let cached = null
    try {
      cached = JSON.parse(fs.readFileSync(file).toString('utf8'))
    } catch (e) {
      cached = null
    }
    if (cached !== null && Date.now() - cached.fetchedAt < CACHE_DAYS * 86400000) {
      return toRanges(cached.records)
    }
    try {
      const
        since = dayOf(new Date()),
        url = API + '?limit=100&where=' + encodeURIComponent('zones="' + zone + '" and end_date>="' + since + '"'),
        data = await requestJson(url, {})
      const records = (data.results || []).map((r) => ({start_date: r.start_date, end_date: r.end_date, population: r.population}))
      fs.writeFileSync(file, JSON.stringify({fetchedAt: Date.now(), records}))
      return toRanges(records)
    } catch (e) {
      return cached !== null ? toRanges(cached.records) : null
    }
  }

export {ZONES, toRanges, getHolidays}
