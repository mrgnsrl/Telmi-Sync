import {ipcMain} from 'electron'
import {formatError} from './Helpers/ErrorMessages.js'
import * as fs from 'fs'
import {getStoresPath, initTmpPath, getTmpPath} from './Helpers/AppPaths.js'
import {requestJsonOrXml} from './Helpers/Request.js'
import runProcess from './Processes/RunProcess.js'
import * as path from 'path'
import {rmDirectory, rmFile} from './Helpers/Files.js'
import {parseStoreResponse} from './Helpers/StoreData.js'
import {buildSeasonAudioList, episodeId, makeRecord, planSeasonPacks, planToBuild, seasonShortLabel} from './Helpers/PodcastSeasons.js'
import {findExistingPack} from './Helpers/ExistingPack.js'
import {getTelmiSyncParams} from './Helpers/TelmiSyncParams.js'
import {isPodcastStore} from './Helpers/PodcastSources.js'
import {logger} from './Helpers/Logs.js'
import {readJson, writeJson} from './Helpers/JsonFiles.js'
import {podcastAge} from './Helpers/PodcastAge.js'
import {getLibraryLocation, getStoriesPath} from './Helpers/AppPaths.js'
import {CURRENT_PACK_FORMAT, stepsFor} from './Helpers/PackFormat.js'
import {RETRYABLE, dismissError, setFailedProvider, tasksSnapshot} from './Helpers/TasksRegistry.js'

const log = logger('downloads')
const corrupt = (aside) => log.error('Unreadable file kept aside: ' + aside)
const readStoresJson = (name, fallback) => readJson(getStoresPath(name), fallback, corrupt)
// the library is on a disk that is not plugged in: nothing is downloaded or built (it would go to the
// internal disk, and every followed pack would be built again there)
const libraryMissing = () => getLibraryLocation().missing === true

const SEASON_PACKS_FILE = 'season-packs.json'
// Podcasts followed automatically: their season packs are created and updated in the background,
// then sent to the consoles that have the automatic update on (see TelmiWifi.js and AUTO_PACKS_FILE).
const FOLLOWS_FILE = 'podcast-follows.json'
const AUTO_PACKS_FILE = 'podcast-auto-packs.json'
const AUTO_CHECK_INTERVAL = 3 * 3600000
// a failed download / build is tried again by itself, up to MAX_ATTEMPTS in all
const MAX_ATTEMPTS = 3
// downloads still to do, kept on disk: they start again when Telmi Sync is opened again
const QUEUE_FILE = 'downloads-queue.json'
// below this free space on the disk, downloads stop (an episode pack takes up to several hundred MB while built)
const MIN_FREE_BYTES = 2 * 1024 * 1024 * 1024

const
  freeOn = (dir) => {
    try {
      const st = fs.statfsSync(dir)
      return st.bavail * st.bsize
    } catch (e) {
      return Infinity
    }
  },
  // the temporary folder and the library can be on two disks: the fuller one decides
  freeBytes = () => Math.min(freeOn(getTmpPath()), freeOn(getLibraryLocation().current)),
  diskFull = () => freeBytes() < MIN_FREE_BYTES,
  LOW_FREE_BYTES = 5 * 1024 * 1024 * 1024,
  // left over by a build stopped abruptly (Telmi Sync closed, crash): removed at start
  cleanBuilderTmp = () => {
    try {
      fs.readdirSync(getTmpPath()).filter((n) => n.startsWith('store-builder')).forEach((n) => rmDirectory(path.join(getTmpPath(), n)))
    } catch (e) {
      // nothing to clean
    }
  }
const RETRY_DELAY = 5000

const
  readSeasonPacks = () => {
    const data = readStoresJson(SEASON_PACKS_FILE, {})
    return data && typeof data.packs === 'object' && data.packs !== null ? data.packs : {}
  },
  writeSeasonPack = (key, record) => {
    const packs = readSeasonPacks()
    packs[key] = record
    writeJson(getStoresPath(SEASON_PACKS_FILE), {packs})
  }

const
  readFollows = () => {
    const data = readStoresJson(FOLLOWS_FILE, {})
    return data && typeof data.follows === 'object' && data.follows !== null ? data.follows : {}
  },
  writeFollows = (follows) => writeJson(getStoresPath(FOLLOWS_FILE), {follows}),
  // uuids of the packs built automatically: new ones go to the consoles by themselves
  addAutoPack = (uuid) => {
    const data = readStoresJson(AUTO_PACKS_FILE, {}), uuids = data && Array.isArray(data.uuids) ? data.uuids : []
    if (!uuids.includes(uuid)) {
      writeJson(getStoresPath(AUTO_PACKS_FILE), {uuids: [...uuids, uuid]})
    }
  }

const checkStore = (store) => {
  return typeof store === 'object' && store !== null &&
    typeof store.name === 'string' && store.name !== '' &&
    typeof store.url === 'string' && store.url !== ''
}

function mainEventStores(mainWindow) {
  ipcMain.on(
    'stores-get',
    async () => {
      const storesPath = getStoresPath('stores.json')
      const defaultStores = [
        {
          name: 'Telmi Interactive',
          url: 'https://gist.githubusercontent.com/DantSu/49ed776755f3a01c995e78e3fd1cb79f/raw/telmi-interactive.json',
          deletable: false
        },
        {
          name: 'Litteratureaudio.com',
          url: 'https://gist.githubusercontent.com/DantSu/c6a58c2d0f3b4dc01ed6cdeed6b93ebb/raw/litteratureaudio.json',
          deletable: false
        }
      ]

      const read = readStoresJson('stores.json', null)
      const jsonStores = read && Array.isArray(read.stores) ? read : {stores: []}

      if (!defaultStores.filter((store) => jsonStores.stores.find((s) => store.url === s.url) === undefined).length) {
        return mainWindow.webContents.send('stores-data', jsonStores.stores)
      }

      const newStores = [
        ...defaultStores,
        ...jsonStores.stores.filter((store) => defaultStores.find((s) => store.url === s.url) === undefined).map((store) => ({
          ...store,
          deletable: true
        }))
      ]
      writeJson(storesPath, {stores: newStores})
      mainWindow.webContents.send('stores-data', newStores)
    }
  )

  ipcMain.on(
    'store-add',
    async (event, store) => {
      if (checkStore(store)) {
        const
          storesPath = getStoresPath('stores.json'),
          read = readStoresJson('stores.json', null),
          stores = read && Array.isArray(read.stores) ? read.stores : []

        if (stores.find((s) => s.url === store.url) === undefined) {
          writeJson(storesPath, {stores: [...stores, store]})
          ipcMain.emit('stores-get')
        }
      }
    }
  )
  ipcMain.on(
    'store-update',
    async (event, store) => {
      if (checkStore(store)) {
        const storesPath = getStoresPath('stores.json')

        const read = readStoresJson('stores.json', null)
        if (read && Array.isArray(read.stores)) {
          writeJson(storesPath, {stores: read.stores.map((s) => s.url !== store.url ? s : store)})
        }
      }
    }
  )
  ipcMain.on(
    'store-delete',
    async (event, store) => {
      if (checkStore(store)) {
        const storesPath = getStoresPath('stores.json')

        const read = readStoresJson('stores.json', null)
        if (read && Array.isArray(read.stores)) {
          writeJson(storesPath, {stores: read.stores.filter((s) => s.url !== store.url)})
        }

        ipcMain.emit('stores-get')
      }
    }
  )

  ipcMain.on(
    'store-remote-get',
    async (event, store) => {
      if (checkStore(store)) {
        requestJsonOrXml(store.url, {})
          .then((response) => mainWindow.webContents.send('store-remote-data', parseStoreResponse(response)))
          .catch((e) => {
            log.warn('Store unreachable ' + store.url + ': ' + formatError(e))
            mainWindow.webContents.send('store-remote-data', null, formatError(e))
          })
      }
    }
  )

  // Downloads that fail are tried again by themselves (MAX_ATTEMPTS in all), a few seconds later; the ones that
  // still fail are kept for the "Retry" button (<task>-retry).
  let downloadTaskRunning = null, downloadQueue = [], downloadFailed = [], downloadCancelled = false, downloadRetryTimer = null
  let buildTaskRunning = null, buildFailed = null, buildCancelled = false, buildRetryTimer = null
  let downloadCurrent = null, buildCurrent = null, seasonActive = null

  // "Téléchargements" tab (Helpers/TasksRegistry.js): the failed downloads that can be retried come from here
  const
    failedDownloads = () => [
      ...downloadFailed.map((st) => ({task: 'store-download', title: st.title, error: st.error || ''})),
      ...(buildFailed !== null ? [{task: 'store-build', title: buildFailed.title, error: buildFailed.error || ''}] : []),
      ...seasonFailed.map((f) => ({task: 'season-packs-build', title: f.title, error: f.error || ''}))
    ],
    sendDownloads = () => mainWindow.webContents.send('downloads-data', tasksSnapshot()),
    // what is not finished yet (current ones included) and what failed, written at each step
    persistQueues = () => {
      // an item waiting for its retry is both "current" and in the queue: kept once
      const once = (items) => items.filter((it, k) => items.findIndex((x) => (x.key || x.title) === (it.key || it.title)) === k)
      try {
        writeJson(getStoresPath(QUEUE_FILE), ({
          downloads: once([...(downloadCurrent !== null ? [downloadCurrent] : []), ...downloadQueue]).map((st) => ({...st, attempt: 1})),
          build: buildCurrent,
          // the season build running, then those waiting their turn (other podcasts)
          seasons: [
            ...(seasonActive === null ? [] : [{
              storeUrl: seasonActive.storeUrl,
              storeInfo: seasonActive.storeInfo,
              options: seasonActive.options,
              auto: seasonActive.auto,
              items: [...(seasonActive.current ? [seasonActive.current] : []), ...seasonActive.queue]
            }]),
            ...seasonPending.map((j) => ({storeUrl: j.storeUrl, storeInfo: j.storeInfo, options: j.options, auto: j.auto, items: j.items}))
          ].map((j) => ({...j, items: once(j.items).map((it) => ({...it, attempt: 1}))})),
          failed: {downloads: downloadFailed, build: buildFailed, seasons: seasonFailed}
        }))
      } catch (e) {
        // not kept: nothing to resume
      }
    },
    // the window gets the message (and the tab is refreshed by the registry, see electron.js); queues kept on disk
    notify = (channel, ...args) => {
      mainWindow.webContents.send(channel, ...args)
      if (!channel.endsWith('-task') || args[1] === 'initialize' || args[1] === 'retrying' || args[0] === '') {
        persistQueues()
      }
    }
  setFailedProvider(failedDownloads)
  ipcMain.on('downloads-get', sendDownloads)
  // a failed download removed from the list without retrying it
  ipcMain.on('downloads-dismiss', (event, task, title) => {
    if (!RETRYABLE.includes(task)) {
      dismissError(task, title) // a failed transfer: nothing to retry here
    } else if (task === 'store-download') {
      downloadFailed = downloadFailed.filter((st) => st.title !== title)
    } else if (task === 'store-build') {
      buildFailed = null
    } else if (task === 'season-packs-build') {
      seasonFailed = seasonFailed.filter((f) => f.title !== title)
    }
    persistQueues()
    sendDownloads()
  })
  // the lists (Synchronize, Studio...) show each story as soon as it is ready, not at the end of the whole queue
  let refreshTimer = null
  const refreshLocalStories = () => {
    clearTimeout(refreshTimer)
    refreshTimer = setTimeout(() => ipcMain.emit('local-stories-get'), 1500)
  }

  // under 5 GB: said once an hour, before downloads stop (2 GB)
  let lowSpaceWarnedAt = 0
  const warnLowSpace = () => {
    const free = freeBytes()
    if (free >= MIN_FREE_BYTES && free < LOW_FREE_BYTES && Date.now() - lowSpaceWarnedAt > 3600000) {
      lowSpaceWarnedAt = Date.now()
      log.warn('Low disk space: ' + Math.round(free / 1e8) / 10 + ' GB free')
      mainWindow.webContents.send('error-warning', {title: 'storage-low-title', message: 'storage-low-message'})
    }
  }

  const runDownload = () => {
    if (!downloadQueue.length) {
      downloadTaskRunning = null
      notify('store-download-task', '', '', 0, 0)
      return ipcMain.emit('local-stories-get')
    }

    warnLowSpace()
    if (diskFull() || libraryMissing()) {
      // not enough space, or the library disk unplugged: everything waiting goes to the failed list ("Retry" later)
      const reason = libraryMissing() ? 'library-missing' : 'disk-full'
      downloadFailed.push(...downloadQueue.splice(0).map((st) => ({...st, attempt: 1, error: reason})))
      log.error((reason === 'disk-full' ? 'Disk almost full' : 'Library disk not plugged in') + ': downloads stopped')
      notify('store-download-error', '', reason)
      return runDownload()
    }
    const story = downloadQueue.shift()
    let failure = null
    downloadCancelled = false
    downloadCurrent = story
    notify('store-download-task', story.title, (story.attempt || 1) > 1 ? 'retrying' : 'initialize', 0, 1)
    notify('store-download-waiting', downloadQueue)

    downloadTaskRunning = runProcess(
      mainWindow,
      path.join('Store', 'StoreDownload.js'),
      [story.download],
      () => {
        log.info('Downloaded: ' + story.title)
        refreshLocalStories()
      },
      (message, current, total) => {
        notify('store-download-task', story.title, message, current, total)
      },
      (error) => {
        failure = error
      },
      () => {
        downloadCurrent = null
        if (failure !== null) {
          const attempt = story.attempt || 1
          if (!downloadCancelled && attempt < MAX_ATTEMPTS) {
            log.warn('Download failed, retrying (' + attempt + '/' + MAX_ATTEMPTS + '): ' + story.title + ' — ' + failure)
            const again = {...story, attempt: attempt + 1}
            downloadQueue.unshift(again)
            downloadRetryTimer = setTimeout(() => {
              downloadRetryTimer = null
              runDownload()
            }, RETRY_DELAY)
            return
          }
          log.error('Download failed after ' + attempt + ' attempt(s): ' + story.title + ' — ' + failure)
          downloadFailed.push({...story, attempt: 1, error: failure})
          notify('store-download-error', story.title, failure)
        }
        runDownload()
      }
    )
  }
  ipcMain.on('store-download', async (event, stories) => {
    downloadQueue.push(...stories)
    if (downloadTaskRunning === null) {
      runDownload()
    }
  })
  // title: only this download, otherwise every failed one
  ipcMain.on('store-download-retry', (event, title) => {
    const again = downloadFailed.filter((st) => !title || st.title === title)
    downloadFailed = downloadFailed.filter((st) => !again.includes(st))
    downloadQueue.push(...again)
    sendDownloads()
    if (downloadTaskRunning === null) {
      runDownload()
    }
  })
  ipcMain.on(
    'store-download-cancel',
    async () => {
      if (downloadRetryTimer !== null) {
        // cancelled while waiting for its retry: that one is dropped, the next ones go on
        clearTimeout(downloadRetryTimer)
        downloadRetryTimer = null
        downloadQueue.shift()
        return runDownload()
      }
      if (downloadTaskRunning !== null) {
        downloadCancelled = true
        downloadTaskRunning.process.kill()
      }
    }
  )


  const runBuild = (audioList, attempt) => {
    warnLowSpace()
    if (diskFull() || libraryMissing()) {
      const reason = libraryMissing() ? 'library-missing' : 'disk-full'
      buildFailed = {...audioList, error: reason}
      buildCurrent = null
      buildTaskRunning = null
      notify('store-build-error', audioList.title, reason)
      notify('store-build-task', '', '', 0, 0)
      return
    }
    let failure = null, built = false
    buildCancelled = false
    buildCurrent = audioList
    notify('store-build-task', audioList.title, attempt > 1 ? 'retrying' : 'initialize', 0, 1)
    notify('store-build-waiting', [])

    const pathJson = path.join(initTmpPath('store'), 'store-builder.json')

    rmFile(pathJson)
    fs.mkdirSync(path.dirname(pathJson), {recursive: true})
    fs.writeFileSync(pathJson, JSON.stringify(audioList))

    buildTaskRunning = runProcess(
      mainWindow,
      path.join('Store', 'StoreBuild.js'),
      [pathJson],
      () => {
        built = true
      },
      (message, current, total) => {
        notify('store-build-task', audioList.title, message, current, total)
      },
      (error) => {
        failure = error
      },
      () => {
        if (!built && failure === null && !buildCancelled) {
          failure = 'build-interrupted'
        }
        if (failure !== null) {
          if (!buildCancelled && attempt < MAX_ATTEMPTS) {
            log.warn('Pack build failed, retrying (' + attempt + '/' + MAX_ATTEMPTS + '): ' + audioList.title + ' — ' + failure)
            buildRetryTimer = setTimeout(() => {
              buildRetryTimer = null
              runBuild(audioList, attempt + 1)
            }, RETRY_DELAY)
            return
          }
          log.error('Pack build failed: ' + audioList.title + ' — ' + failure)
          buildFailed = {...audioList, error: failure}
          notify('store-build-error', audioList.title, failure)
        }
        buildCurrent = null
        buildTaskRunning = null
        notify('store-build-task', '', '', 0, 0)
        ipcMain.emit('local-stories-get')
      }
    )
  }
  ipcMain.on('store-build', async (event, audioList) => runBuild({...audioList, removeAds: getTelmiSyncParams().podcastsRemoveAds === true}, 1))
  ipcMain.on('store-build-retry', () => {
    if (buildFailed !== null && buildTaskRunning === null) {
      const {error, ...audioList} = buildFailed
      buildFailed = null
      sendDownloads()
      runBuild(audioList, 1)
    }
  })

  ipcMain.on(
    'store-build-cancel',
    async () => {
      if (buildRetryTimer !== null) {
        clearTimeout(buildRetryTimer)
        buildRetryTimer = null
        buildCurrent = null
        buildTaskRunning = null
        notify('store-build-task', '', '', 0, 0)
        return
      }
      if (buildTaskRunning !== null) {
        buildCancelled = true
        buildTaskRunning.process.kill()
      }
    }
  )

  // One pack per podcast season, rebuilt when new episodes are published.
  const seasonPlan = (storeUrl, storeInfo, episodes, localUuids, options) => planSeasonPacks(
    storeUrl,
    storeInfo.title,
    episodes,
    Object.fromEntries(Object.entries(readSeasonPacks()).filter(([, r]) => r.storeUrl === storeUrl)),
    Array.isArray(localUuids) ? localUuids : null,
    options.labels || {},
    getTelmiSyncParams().podcastsRemoveAds === true
  )

  ipcMain.on(
    'season-packs-plan-get',
    async (event, storeUrl, storeInfo, episodes, localUuids, options) => {
      const plan = seasonPlan(storeUrl, storeInfo, episodes, localUuids, options || {})
      mainWindow.webContents.send(
        'season-packs-plan-data',
        storeUrl,
        plan.map((p) => ({
          key: p.key, season: p.season, part: p.part, title: p.title, uuid: p.record ? p.record.uuid : null,
          version: p.record ? p.record.version : null, status: p.status, count: p.episodes.length, newCount: p.newCount,
          // content of the pack, shown when the parent clicks it (new episodes flagged on an update)
          episodes: p.episodes.map((e) => ({
            title: e.title || '',
            date: e.created_at || null,
            image: e.image || null,
            isNew: p.record !== null && !(p.record.ids || []).includes(episodeId(e))
          }))
        }))
      )
    }
  )

  let seasonTaskRunning = null, seasonCancelled = false, seasonFailed = []
  // auto: built in the background for a followed podcast; onDone: called when the queue is empty
  // One season build at a time: the others (another podcast, the automatic download, a retry) wait their turn.
  // Two builds at once used to share the same temporary folder and break each other.
  const seasonPending = []
  const enqueueSeason = (storeUrl, storeInfo, items, options, auto = false, onDone = () => {}) => {
    const queued = new Set([
      ...(seasonActive !== null ? [seasonActive.current, ...seasonActive.queue].filter(Boolean).map((it) => it.key) : []),
      ...seasonPending.flatMap((j) => j.items.map((it) => it.key))
    ])
    const fresh = items.filter((it) => !queued.has(it.key))
    if (!fresh.length) {
      return onDone()
    }
    if (seasonActive === null && seasonTaskRunning === null) {
      seasonCancelled = false
      return runSeasonBuild(storeUrl, storeInfo, fresh, options, auto, onDone)
    }
    seasonPending.push({storeUrl, storeInfo, items: fresh, options, auto, onDone})
    notify('season-packs-build-waiting', [...(seasonActive ? seasonActive.queue : []), ...seasonPending.flatMap((j) => j.items)].map((p) => ({title: p.title})))
  }

  const runSeasonBuild = (storeUrl, storeInfo, queue, options, auto = false, onDone = () => {}) => {
    if (seasonCancelled || !queue.length) {
      seasonTaskRunning = null
      seasonActive = null
      if (seasonCancelled) {
        seasonPending.splice(0).forEach((j) => j.onDone())
      }
      const next = seasonPending.shift()
      if (next !== undefined) {
        onDone()
        seasonCancelled = false
        return runSeasonBuild(next.storeUrl, next.storeInfo, next.items, next.options, next.auto, next.onDone)
      }
      notify('season-packs-build-task', '', '', 0, 0)
      ipcMain.emit('local-stories-get')
      return onDone()
    }

    warnLowSpace()
    if (diskFull() || libraryMissing()) {
      const reason = libraryMissing() ? 'library-missing' : 'disk-full'
      const stopped = [...queue.splice(0).map((it) => ({storeUrl, storeInfo, planItem: {...it, attempt: 1}, options, title: it.title})),
        ...seasonPending.splice(0).flatMap((j) => j.items.map((it) => ({storeUrl: j.storeUrl, storeInfo: j.storeInfo, planItem: {...it, attempt: 1}, options: j.options, title: it.title})))]
      seasonFailed.push(...stopped.map((f) => ({...f, error: reason})))
      log.error((reason === 'disk-full' ? 'Disk almost full' : 'Library disk not plugged in') + ': season packs stopped')
      notify('season-packs-build-error', '', reason)
      return runSeasonBuild(storeUrl, storeInfo, queue, options, auto, onDone)
    }
    const
      planItem = queue.shift(),
      attempt = planItem.attempt || 1,
      // a new pack that is already in the library under another id: that pack is updated instead of a second one
      existing = planItem.record ? null : findExistingPack(getStoriesPath(), {
        downloads: planItem.episodes.map((e) => e.download),
        series: options.storeTitle || storeInfo.title || '',
        seasonLabel: seasonShortLabel(planItem)
      }, new Set(Object.values(readSeasonPacks()).filter((r) => r.storeUrl === storeUrl).map((r) => r.uuid))),
      audioList = buildSeasonAudioList(planItem, storeInfo, {
        ...options,
        // Telmi Sync settings: "standard" (stereo, quality of the original) or "compact" (mono, faster)
        monoAudio: getTelmiSyncParams().podcastsAudioQuality === 'compact',
        // ads inserted by the podcast host removed (Telmi Sync settings, off by default)
        removeAds: getTelmiSyncParams().podcastsRemoveAds === true,
        // age chosen in the form, otherwise recommended by podcasts.telmi.fr or written in the description
        age: options.age > 0 ? options.age : podcastAge(storeUrl, storeInfo),
        uuid: existing ? existing.uuid : 'fffffd-' + Date.now().toString(16) + queue.length,
        ...(existing ? {version: existing.version + 1} : {})
      }),
      pathJson = path.join(getTmpPath(), 'season-pack-builder-' + Date.now() + '.json')
    let failure = null, built = false
    seasonActive = {storeUrl, storeInfo, options, auto, queue, current: planItem}

    notify('season-packs-build-task', audioList.title, attempt > 1 ? 'retrying' : 'initialize', 0, 1)
    notify('season-packs-build-waiting', [...queue, ...seasonPending.flatMap((j) => j.items)].map((p) => ({title: p.title})))

    rmFile(pathJson)
    fs.mkdirSync(path.dirname(pathJson), {recursive: true})
    fs.writeFileSync(pathJson, JSON.stringify(audioList))

    seasonTaskRunning = runProcess(
      mainWindow,
      path.join('Store', 'StoreBuild.js'),
      [pathJson],
      () => {
        built = true
        log.info('Season pack built: ' + audioList.title + ' (' + planItem.episodes.length + ' episodes)')
        writeSeasonPack(planItem.key, makeRecord(storeUrl, planItem, audioList))
        refreshLocalStories()
        if (auto) {
          addAutoPack(audioList.uuid)
          mainWindow.webContents.send('season-packs-auto-built', audioList.title)
        }
      },
      (message, current, total) => notify('season-packs-build-task', audioList.title, message, current, total),
      (error) => {
        failure = error
      },
      () => {
        rmFile(pathJson)
        if (!built && failure === null && !seasonCancelled) {
          // ended without saying "success" (crash, killed by the system): a failure, not a pack silently skipped
          failure = 'build-interrupted'
        }
        if (failure !== null) {
          if (!seasonCancelled && attempt < MAX_ATTEMPTS) {
            log.warn('Season pack failed, retrying (' + attempt + '/' + MAX_ATTEMPTS + '): ' + audioList.title + ' — ' + failure)
            queue.push({...planItem, attempt: attempt + 1})
            return setTimeout(() => runSeasonBuild(storeUrl, storeInfo, queue, options, auto, onDone), RETRY_DELAY)
          }
          log.error('Season pack failed after ' + attempt + ' attempt(s): ' + audioList.title + ' — ' + failure)
          seasonFailed.push({storeUrl, storeInfo, planItem: {...planItem, attempt: 1}, options, title: audioList.title, error: failure})
          notify('season-packs-build-error', audioList.title, failure)
        }
        runSeasonBuild(storeUrl, storeInfo, queue, options, auto, onDone)
      }
    )
  }

  // Podcasts downloaded automatically: those ticked one by one, or every followed podcast (Podcasts tab) when
  // the general setting podcastsAutoDownload is on (with the texts saved in podcastsAutoOptions).
  const autoFollows = () => {
    const follows = readFollows(), params = getTelmiSyncParams()
    if (params.podcastsAutoDownload === true) {
      let stores = []
      try {
        stores = JSON.parse(fs.readFileSync(getStoresPath('stores.json')).toString('utf8')).stores || []
      } catch (e) {
        stores = []
      }
      stores.filter(isPodcastStore).forEach((store) => {
        if (follows[store.url] === undefined) {
          follows[store.url] = {options: params.podcastsAutoOptions || {}, general: true}
        }
      })
    }
    return follows
  }

  // Followed podcasts: the feed is read again every 3 hours (and soon after Telmi Sync starts),
  // new seasons get their pack and packs with new episodes are rebuilt.
  let autoRunning = false
  // Every followed podcast is read, and all their packs to create or update go in the build queue at once
  // (it used to wait until the first podcast was fully built before even looking at the second one).
  // manual: "Update now" button of the Podcasts tab, the podcasts not followed but with packs on the computer get
  // their existing packs updated with the new episodes too (no new season created for them)
  const autoUpdate = async (onlyUrl = null, manual = false) => {
    if (autoRunning) {
      return setTimeout(() => autoUpdate(onlyUrl, manual), 30000)
    }
    if (libraryMissing()) {
      return log.warn('Automatic download skipped: the library disk is not plugged in')
    }
    autoRunning = true
    try {
      // "remove podcast ads" on: the podcasts not followed but with packs on the computer get their existing packs
      // rebuilt without ads too (no new season created for them)
      const follows = autoFollows(), params = getTelmiSyncParams(), adsOnly = new Set()
      if (params.podcastsRemoveAds === true || manual) {
        Object.values(readSeasonPacks()).forEach((r) => {
          if ((manual || r.adsRemoved !== true) && typeof r.storeUrl === 'string' && follows[r.storeUrl] === undefined) {
            follows[r.storeUrl] = {options: params.podcastsAutoOptions || {}, general: true}
            adsOnly.add(r.storeUrl)
          }
        })
      }
      for (const [storeUrl, follow] of Object.entries(follows)) {
        if (onlyUrl !== null && storeUrl !== onlyUrl) {
          continue
        }
        try {
          const parsed = parseStoreResponse(await requestJsonOrXml(storeUrl, {}))
          if (!parsed || parsed.audioList !== true || !Array.isArray(parsed.data)) {
            continue
          }
          // localUuids null: a pack the parent deleted from the computer (sent to the console to save room) is not
          // built again by itself, only when new episodes come (the "Podcasts" page still offers to rebuild it)
          const
            options = follow.options || {},
            queue = planToBuild(seasonPlan(storeUrl, parsed.store, parsed.data, null, options))
              .filter((p) => !adsOnly.has(storeUrl) || p.status === 'update')
          if (queue.length) {
            log.info('Automatic download: ' + queue.length + ' pack(s) to build for ' + (parsed.store.title || storeUrl))
            enqueueSeason(storeUrl, parsed.store, queue, options, true)
          }
          if (follow.general !== true) {
            writeFollows({...readFollows(), [storeUrl]: {...follow, checkedAt: Date.now()}})
          }
        } catch (e) {
          log.warn('Automatic download: feed unreachable ' + storeUrl + ': ' + formatError(e))
        }
      }
    } finally {
      autoRunning = false
    }
  }
  // ---------------------------------------------------------------- packs of older formats
  // When the way packs are built changes (Helpers/PackFormat.js), the season packs already on the computer are
  // brought up to date in the background, step by step (pictures, metadata...), without downloading an episode
  // again: Processes/Store/StoreRepair.js. Runs when nothing else is being built; the consoles then only receive
  // the files that changed (patch.json).
  let maintenanceRunning = false
  const packFolderOf = (uuid) => {
    try {
      const root = getStoriesPath(), name = fs.readdirSync(root).find((n) => n.endsWith('_' + uuid))
      return name === undefined ? null : path.join(root, name)
    } catch (e) {
      return null
    }
  }
  const runRepair = (job) => new Promise((resolve) => {
    const pathJson = path.join(getTmpPath(), 'store-repair-' + Date.now() + '.json')
    fs.mkdirSync(path.dirname(pathJson), {recursive: true})
    fs.writeFileSync(pathJson, JSON.stringify(job))
    let ok = false
    notify('packs-repair-task', job.title, 'initialize', 0, 1)
    runProcess(
      mainWindow,
      path.join('Store', 'StoreRepair.js'),
      [pathJson],
      () => {
        ok = true
      },
      (message, current, total) => notify('packs-repair-task', job.title, message, current, total),
      (error) => log.warn('Pack not updated: ' + job.title + ' — ' + error),
      () => {
        rmFile(pathJson)
        resolve(ok)
      }
    )
  })
  const runMaintenance = async () => {
    if (maintenanceRunning || libraryMissing() || diskFull() || seasonActive !== null || seasonTaskRunning !== null) {
      return
    }
    maintenanceRunning = true
    try {
      const records = readSeasonPacks(), follows = autoFollows(), params = getTelmiSyncParams()
      // packs on the computer built in an older format, by podcast
      const byStore = {}
      Object.entries(records).forEach(([key, record]) => {
        const dir = record && record.uuid ? packFolderOf(record.uuid) : null
        if (dir === null) {
          return
        }
        let format = 1
        try {
          format = JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json')).toString('utf8')).packFormat || 1
        } catch (e) {
          return
        }
        const steps = stepsFor(format)
        if (steps.length) {
          (byStore[record.storeUrl] = byStore[record.storeUrl] || []).push({key, record, dir, steps})
        }
      })
      const stores = Object.entries(byStore)
      if (!stores.length) {
        return
      }
      log.info('Packs of an older format: ' + stores.reduce((n, [, l]) => n + l.length, 0) + ' to bring up to date (format ' + CURRENT_PACK_FORMAT + ')')
      for (const [storeUrl, packs] of stores) {
        if (seasonActive !== null || seasonTaskRunning !== null) {
          break // a build started meanwhile: next round
        }
        let parsed = null
        try {
          parsed = parseStoreResponse(await requestJsonOrXml(storeUrl, {}))
        } catch (e) {
          log.warn('Packs not updated, feed unreachable ' + storeUrl + ': ' + formatError(e))
          continue
        }
        if (!parsed || parsed.audioList !== true || !Array.isArray(parsed.data)) {
          continue
        }
        const
          options = (follows[storeUrl] && follows[storeUrl].options) || params.podcastsAutoOptions || {},
          plan = seasonPlan(storeUrl, parsed.store, parsed.data, null, options),
          age = podcastAge(storeUrl, parsed.store)
        for (const pack of packs) {
          const item = plan.find((p) => p.key === pack.key)
          if (item === undefined || item.status !== 'uptodate') {
            continue // new episodes: rebuilt by the automatic download, in the current format
          }
          const audioList = buildSeasonAudioList(item, parsed.store, {...options, age, uuid: pack.record.uuid})
          const ok = await runRepair({
            title: audioList.title,
            packPath: pack.dir,
            steps: pack.steps,
            audioList,
            metadata: {age: audioList.age, seasonLabel: audioList.seasonLabel, series: audioList.series}
          })
          if (ok) {
            let version = (pack.record.version || 0) + 1
            try {
              version = JSON.parse(fs.readFileSync(path.join(pack.dir, 'metadata.json')).toString('utf8')).version || version
            } catch (e) {
              // the version computed above
            }
            writeSeasonPack(pack.key, {...pack.record, version, age: audioList.age || pack.record.age})
            refreshLocalStories()
          }
        }
      }
    } finally {
      maintenanceRunning = false
      notify('packs-repair-task', '', '', 0, 0)
    }
  }
  setTimeout(runMaintenance, 3 * 60000)
  setInterval(runMaintenance, 15 * 60000)

  // Telmi Sync opened again: what was not finished starts again, and the failed ones are listed again
  const resumeQueues = () => {
    const saved = readStoresJson(QUEUE_FILE, null)
    if (saved === null || typeof saved !== 'object') {
      return
    }
    const failed = saved.failed || {}
    downloadFailed = Array.isArray(failed.downloads) ? failed.downloads : []
    buildFailed = failed.build || null
    seasonFailed = Array.isArray(failed.seasons) ? failed.seasons : []
    if (Array.isArray(saved.downloads) && saved.downloads.length) {
      downloadQueue.push(...saved.downloads)
      if (downloadTaskRunning === null) {
        runDownload()
      }
    }
    if (saved.build && buildTaskRunning === null) {
      runBuild(saved.build, 1)
    }
    const seasons = Array.isArray(saved.seasons) ? saved.seasons : (saved.season ? [saved.season] : [])
    seasons.filter((j) => Array.isArray(j.items) && j.items.length).forEach((j) => {
      seasonCancelled = false
      enqueueSeason(j.storeUrl, j.storeInfo, j.items, j.options || {}, j.auto === true)
    })
    sendDownloads()
  }
  cleanBuilderTmp()
  setTimeout(resumeQueues, 8000)

  setTimeout(() => autoUpdate(), 90000)
  setInterval(() => autoUpdate(), AUTO_CHECK_INTERVAL)

  ipcMain.on('season-packs-auto-run', () => autoUpdate())
  ipcMain.on('podcasts-update-now', () => {
    log.info('Podcasts updated by hand (Podcasts tab)')
    autoUpdate(null, true)
  })
  const sendFollows = () => mainWindow.webContents.send('season-packs-follows-data', Object.keys(readFollows()))
  ipcMain.on('season-packs-follows-get', sendFollows)
  // options: labels, question... as for season-packs-build (the texts of the parent's language)
  ipcMain.on('season-packs-follow', (event, storeUrl, enabled, options) => {
    const follows = readFollows()
    if (enabled === true) {
      follows[storeUrl] = {options: options || {}, followedAt: Date.now()}
    } else {
      delete follows[storeUrl]
    }
    writeFollows(follows)
    sendFollows()
    if (enabled === true) {
      autoUpdate(storeUrl)
    }
  })

  ipcMain.on(
    'season-packs-build',
    async (event, storeUrl, storeInfo, episodes, localUuids, options) => {
      seasonCancelled = false
      const opts = options || {}
      const
        toBuild = planToBuild(seasonPlan(storeUrl, storeInfo, episodes, localUuids, opts)),
        // options.keys: build only these packs (one season), otherwise every new or updated pack
        selected = Array.isArray(opts.keys) ? toBuild.filter((p) => opts.keys.includes(p.key)) : toBuild
      enqueueSeason(storeUrl, storeInfo, selected, opts)
    }
  )

  // "Retry" button: the packs that failed MAX_ATTEMPTS times, store after store
  ipcMain.on('season-packs-build-retry', (event, title) => {
    const failed = seasonFailed.filter((f) => !title || f.title === title)
    seasonFailed = seasonFailed.filter((f) => !failed.includes(f))
    sendDownloads()
    seasonCancelled = false
    const next = () => {
      if (!failed.length) {
        return
      }
      const first = failed[0], same = failed.filter((f) => f.storeUrl === first.storeUrl)
      same.forEach((f) => failed.splice(failed.indexOf(f), 1))
      enqueueSeason(first.storeUrl, first.storeInfo, same.map((f) => f.planItem), first.options, false, next)
    }
    next()
  })

  ipcMain.on(
    'season-packs-build-cancel',
    async () => {
      seasonCancelled = true
      if (seasonTaskRunning !== null) {
        seasonTaskRunning.process.kill()
      }
    }
  )
}

export default mainEventStores
