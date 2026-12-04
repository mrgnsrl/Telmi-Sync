import {ipcMain} from 'electron'
import * as fs from 'fs'
import {getStoresPath, initTmpPath} from './Helpers/AppPaths.js'
import {requestJsonOrXml} from './Helpers/Request.js'
import runProcess from './Processes/RunProcess.js'
import * as path from 'path'
import {rmFile} from './Helpers/Files.js'
import {parseStoreResponse} from './Helpers/StoreData.js'
import {buildSeasonAudioList, makeRecord, planSeasonPacks, planToBuild} from './Helpers/PodcastSeasons.js'

const SEASON_PACKS_FILE = 'season-packs.json'

const
  readSeasonPacks = () => {
    try {
      const data = JSON.parse(fs.readFileSync(getStoresPath(SEASON_PACKS_FILE)).toString('utf8'))
      return typeof data.packs === 'object' && data.packs !== null ? data.packs : {}
    } catch (e) {
      return {}
    }
  },
  writeSeasonPack = (key, record) => {
    const packs = readSeasonPacks()
    packs[key] = record
    fs.writeFileSync(getStoresPath(SEASON_PACKS_FILE), JSON.stringify({packs}))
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

      if (!fs.existsSync(storesPath)) {
        fs.writeFileSync(storesPath, JSON.stringify({stores: defaultStores}))
      }

      const jsonStores = JSON.parse(fs.readFileSync(storesPath).toString('utf8'))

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
      fs.writeFileSync(storesPath, JSON.stringify({stores: newStores}))
      mainWindow.webContents.send('stores-data', newStores)
    }
  )

  ipcMain.on(
    'store-add',
    async (event, store) => {
      if (checkStore(store)) {
        const
          storesPath = getStoresPath('stores.json'),
          storesContent = fs.existsSync(storesPath) ? JSON.parse(fs.readFileSync(storesPath).toString('utf8')) : {}

        if (storesContent.stores.find((s) => s.url === store.url) === undefined) {
          fs.writeFileSync(
            storesPath,
            JSON.stringify({
              stores: [
                ...storesContent.stores,
                store
              ]
            })
          )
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

        if (fs.existsSync(storesPath)) {
          fs.writeFileSync(
            storesPath,
            JSON.stringify({
              stores: JSON
                .parse(fs.readFileSync(storesPath).toString('utf8'))
                .stores
                .map((s) => s.url !== store.url ? s : store)
            })
          )
        }
      }
    }
  )
  ipcMain.on(
    'store-delete',
    async (event, store) => {
      if (checkStore(store)) {
        const storesPath = getStoresPath('stores.json')

        if (fs.existsSync(storesPath)) {
          fs.writeFileSync(
            storesPath,
            JSON.stringify({
              stores: JSON
                .parse(fs.readFileSync(storesPath).toString('utf8'))
                .stores
                .filter((s) => s.url !== store.url)
            })
          )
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
            console.log(e.toString())
          })
      }
    }
  )

  let downloadTaskRunning = null
  const runDownload = (stories) => {
    if (!stories.length) {
      downloadTaskRunning = null
      mainWindow.webContents.send('store-download-task', '', '', 0, 0)
      return ipcMain.emit('local-stories-get')
    }

    const story = stories.shift()
    mainWindow.webContents.send('store-download-task', story.title, 'initialize', 0, 1)
    mainWindow.webContents.send('store-download-waiting', stories)

    downloadTaskRunning = runProcess(
      mainWindow,
      path.join('Store', 'StoreDownload.js'),
      [story.download],
      () => {
      },
      (message, current, total) => {
        mainWindow.webContents.send('store-download-task', story.title, message, current, total)
      },
      (error) => {
        mainWindow.webContents.send('store-download-error', story.title, error)
      },
      () => runDownload(stories)
    )
  }
  ipcMain.on('store-download', async (event, stories) => runDownload(stories))
  ipcMain.on(
    'store-download-cancel',
    async () => {
      if (downloadTaskRunning !== null) {
        downloadTaskRunning.process.kill()
      }
    }
  )


  let buildTaskRunning = null
  ipcMain.on('store-build', async (event, audioList) => {
    mainWindow.webContents.send('store-build-task', audioList.title, 'initialize', 0, 1)
    mainWindow.webContents.send('store-build-waiting', [])

    const pathJson = path.join(initTmpPath('store'), 'store-builder.json')

    rmFile(pathJson)
    fs.writeFileSync(pathJson, JSON.stringify(audioList))

    buildTaskRunning = runProcess(
      mainWindow,
      path.join('Store', 'StoreBuild.js'),
      [pathJson],
      () => {
      },
      (message, current, total) => {
        mainWindow.webContents.send('store-build-task', audioList.title, message, current, total)
      },
      (error) => {
        mainWindow.webContents.send('store-build-error', audioList.title, error)
      },
      () => {
        buildTaskRunning = null
        mainWindow.webContents.send('store-build-task', '', '', 0, 0)
        ipcMain.emit('local-stories-get')
      }
    )
  })

  ipcMain.on(
    'store-build-cancel',
    async () => {
      if (buildTaskRunning !== null) {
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
    options.labels || {}
  )

  ipcMain.on(
    'season-packs-plan-get',
    async (event, storeUrl, storeInfo, episodes, localUuids, options) => {
      const plan = seasonPlan(storeUrl, storeInfo, episodes, localUuids, options || {})
      mainWindow.webContents.send(
        'season-packs-plan-data',
        storeUrl,
        plan.map((p) => ({key: p.key, season: p.season, part: p.part, title: p.title, uuid: p.record ? p.record.uuid : null, version: p.record ? p.record.version : null, status: p.status, count: p.episodes.length, newCount: p.newCount}))
      )
    }
  )

  let seasonTaskRunning = null, seasonCancelled = false
  const runSeasonBuild = (storeUrl, storeInfo, queue, options) => {
    if (seasonCancelled || !queue.length) {
      seasonTaskRunning = null
      mainWindow.webContents.send('season-packs-build-task', '', '', 0, 0)
      return ipcMain.emit('local-stories-get')
    }

    const
      planItem = queue.shift(),
      audioList = buildSeasonAudioList(planItem, storeInfo, {...options, uuid: 'fffffd-' + Date.now().toString(16) + queue.length}),
      pathJson = path.join(initTmpPath('store'), 'season-pack-builder.json')

    mainWindow.webContents.send('season-packs-build-task', audioList.title, 'initialize', 0, 1)
    mainWindow.webContents.send('season-packs-build-waiting', queue.map((p) => ({title: p.title})))

    rmFile(pathJson)
    fs.writeFileSync(pathJson, JSON.stringify(audioList))

    seasonTaskRunning = runProcess(
      mainWindow,
      path.join('Store', 'StoreBuild.js'),
      [pathJson],
      () => writeSeasonPack(planItem.key, makeRecord(storeUrl, planItem, audioList)),
      (message, current, total) => mainWindow.webContents.send('season-packs-build-task', audioList.title, message, current, total),
      (error) => mainWindow.webContents.send('season-packs-build-error', audioList.title, error),
      () => runSeasonBuild(storeUrl, storeInfo, queue, options)
    )
  }

  ipcMain.on(
    'season-packs-build',
    async (event, storeUrl, storeInfo, episodes, localUuids, options) => {
      seasonCancelled = false
      const opts = options || {}
      const
        toBuild = planToBuild(seasonPlan(storeUrl, storeInfo, episodes, localUuids, opts)),
        // options.keys: build only these packs (one season), otherwise every new or updated pack
        selected = Array.isArray(opts.keys) ? toBuild.filter((p) => opts.keys.includes(p.key)) : toBuild
      runSeasonBuild(storeUrl, storeInfo, selected, opts)
    }
  )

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
