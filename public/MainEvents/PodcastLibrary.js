import {ipcMain} from 'electron'
import * as fs from 'fs'
import {getStoresPath, getStoriesPath} from './Helpers/AppPaths.js'
import {requestJson, requestJsonOrXml} from './Helpers/Request.js'
import {parseStoreResponse} from './Helpers/StoreData.js'
import {readStories} from './Helpers/Stories.js'
import {planSeasonPacks} from './Helpers/PodcastSeasons.js'
import {appleSearchToPodcasts, appleTopToIds, appleLookupToPodcasts, isPodcastStore, APPLE_KIDS_CHARTS, mergeCharts, isKidsPodcast} from './Helpers/PodcastSources.js'

// "Podcasts" tab: followed podcasts (RSS stores) with their season packs state, and podcast discovery.

const
  readStores = () => {
    try {
      return JSON.parse(fs.readFileSync(getStoresPath('stores.json')).toString('utf8')).stores || []
    } catch (e) {
      return []
    }
  },
  writeStores = (stores) => fs.writeFileSync(getStoresPath('stores.json'), JSON.stringify({stores})),
  readSeasonRecords = (storeUrl) => {
    try {
      const packs = JSON.parse(fs.readFileSync(getStoresPath('season-packs.json')).toString('utf8')).packs || {}
      return Object.fromEntries(Object.entries(packs).filter(([, r]) => r.storeUrl === storeUrl))
    } catch (e) {
      return {}
    }
  },
  // remembers whether a store turned out to be a podcast, so it is listed in the right tab
  markStoreKind = (url, podcast) => {
    const stores = readStores()
    if (stores.some((s) => s.url === url && s.podcast !== podcast)) {
      writeStores(stores.map((s) => s.url === url ? {...s, podcast} : s))
    }
  },
  appleCache = {top: null, topAt: 0}

function mainEventPodcastLibrary(mainWindow) {
  ipcMain.on('podcasts-followed-get', async (event, labels) => {
    const
      stores = readStores().filter(isPodcastStore),
      localUuids = readStories(getStoriesPath()).stories.map((s) => s.uuid),
      podcasts = await Promise.all(stores.map(async (store) => {
        try {
          const data = parseStoreResponse(await requestJsonOrXml(store.url, {}))
          if (!data || !data.audioList) {
            markStoreKind(store.url, false)
            return null
          }
          markStoreKind(store.url, true)
          const plan = planSeasonPacks(store.url, data.store.title, data.data, readSeasonRecords(store.url), localUuids, labels || {})
          return {
            store: {...store, podcast: true},
            title: data.store.title,
            cover: data.store.cover,
            description: data.store.description,
            episodes: data.data.length,
            packs: {
              total: plan.length,
              new: plan.filter((p) => p.status === 'new').length,
              update: plan.filter((p) => p.status === 'update').length,
              newEpisodes: plan.filter((p) => p.status === 'update').reduce((n, p) => n + p.newCount, 0),
              uptodate: plan.filter((p) => p.status === 'uptodate').length,
              built: plan.filter((p) => p.status !== 'new').length
            },
            error: null
          }
        } catch (e) {
          return {store: {...store, podcast: true}, title: store.name, cover: null, description: '', episodes: 0, packs: null, error: 'podcast-unreachable'}
        }
      }))
    mainWindow.webContents.send('podcasts-followed-data', podcasts.filter((p) => p !== null))
  })

  ipcMain.on('podcast-follow', (event, podcast) => {
    if (typeof podcast.url !== 'string' || podcast.url === '' || typeof podcast.name !== 'string') {
      return
    }
    const stores = readStores()
    if (!stores.some((s) => s.url === podcast.url)) {
      writeStores([...stores, {name: podcast.name, url: podcast.url, deletable: true, podcast: true}])
    }
    ipcMain.emit('stores-get')
    mainWindow.webContents.send('podcast-follow-done', podcast.url)
  })

  ipcMain.on('podcast-unfollow', (event, url) => {
    writeStores(readStores().filter((s) => s.url !== url))
    ipcMain.emit('stores-get')
    mainWindow.webContents.send('podcast-follow-done', url)
  })

  // Apple Podcasts: top "Kids & Family" podcasts in France, then their RSS feeds (lookup).
  ipcMain.on('podcasts-apple-top-get', async () => {
    try {
      if (appleCache.top === null || Date.now() - appleCache.topAt > 6 * 3600000) {
        // every kids chart Apple publishes in France, merged by interest (best rank first)
        const charts = await Promise.all(APPLE_KIDS_CHARTS.map((genre) =>
          requestJson('https://itunes.apple.com/fr/rss/toppodcasts/limit=200/genre=' + genre + '/json', {})
            .then(appleTopToIds)
            .catch(() => [])))
        const ids = mergeCharts(charts), podcasts = []
        for (let i = 0; i < ids.length; i += 100) {
          const batch = ids.slice(i, i + 100)
          const lookup = await requestJson('https://itunes.apple.com/lookup?country=fr&id=' + batch.join(','), {}).catch(() => ({}))
          podcasts.push(...appleLookupToPodcasts(lookup, batch))
        }
        appleCache.top = podcasts.filter(isKidsPodcast)
        appleCache.topAt = Date.now()
      }
      mainWindow.webContents.send('podcasts-apple-top-data', appleCache.top, null)
    } catch (e) {
      mainWindow.webContents.send('podcasts-apple-top-data', [], 'podcast-search-error')
    }
  })

  ipcMain.on('podcasts-apple-search', async (event, term) => {
    const query = String(term || '').trim()
    if (query.length < 2) {
      return mainWindow.webContents.send('podcasts-apple-search-data', query, [], null)
    }
    try {
      const json = await requestJson('https://itunes.apple.com/search?media=podcast&country=fr&limit=50&term=' + encodeURIComponent(query), {})
      mainWindow.webContents.send('podcasts-apple-search-data', query, appleSearchToPodcasts(json), null)
    } catch (e) {
      mainWindow.webContents.send('podcasts-apple-search-data', query, [], 'podcast-search-error')
    }
  })
}

export default mainEventPodcastLibrary
