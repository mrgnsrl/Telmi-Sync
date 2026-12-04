import {ipcMain} from 'electron'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import runProcess from './Processes/RunProcess.js'
import {getStoresPath, getStoriesPath} from './Helpers/AppPaths.js'
import {readStories} from './Helpers/Stories.js'
import {getLatestTelmiOSUpdate} from './Helpers/ForkReleases.js'
import {isNewerVersion, versionStringToObject} from './Helpers/Version.js'
import {candidateHosts, compareStories, transferStory, deleteItem, getInfo, getLogs, getParameters, power, hostKey, listMusic, listStories, parseHost, scanConsoles, setName, setParameters, setTime} from './Helpers/TelmiRemote.js'

const CONSOLES_FILE = 'wifi-consoles.json'

const
  readConsoles = () => {
    try {
      const data = JSON.parse(fs.readFileSync(getStoresPath(CONSOLES_FILE)).toString('utf8'))
      return Array.isArray(data.consoles) ? data.consoles : []
    } catch (e) {
      return []
    }
  },
  writeConsoles = (consoles) => fs.writeFileSync(getStoresPath(CONSOLES_FILE), JSON.stringify({consoles})),
  toRemote = (c) => ({...parseHost(c.host), token: c.token, timeout: 4000}),
  timeSynced = new Map(), // host -> last clock sync (ms)
  latestRelease = {checkedAt: 0, update: null},

  // Latest Telmi OS release of the fork, checked at most every 30 minutes.
  getLatestRelease = async () => {
    if (Date.now() - latestRelease.checkedAt > 1800000) {
      latestRelease.checkedAt = Date.now()
      try {
        latestRelease.update = await getLatestTelmiOSUpdate()
      } catch (e) {
        latestRelease.update = null
      }
    }
    return latestRelease.update
  },

  isUpdateAvailable = (consoleVersion, update) => update !== null &&
    versionStringToObject(update.version || '') !== null &&
    (versionStringToObject(consoleVersion || '') === null || isNewerVersion(consoleVersion, update.version)),

  // Reachability and stories of a saved console. Never throws.
  probe = async (c) => {
    if (parseHost(c.host) === null) {
      return {...c, online: false, error: 'wifi-invalid-host', stories: []}
    }
    const remote = toRemote(c)
    try {
      const info = await getInfo(remote)
      const stories = await listStories(remote)
      let music = []
      try {
        music = await listMusic(remote)
      } catch (e) {
        music = []
      }
      // set the console clock (quiet hours) once in a while: the console loses it at each boot
      if (!timeSynced.has(c.host) || Date.now() - timeSynced.get(c.host) > 600000) {
        try {
          await setTime(remote)
          timeSynced.set(c.host, Date.now())
        } catch (e) {
          // older console server without /api/time
        }
      }
      let locked = false
      try {
        locked = (await getParameters(remote)).remoteLock === true
      } catch (e) {
        locked = false
      }
      const update = await getLatestRelease()
      return {
        ...c,
        name: info.name || c.name,
        online: true,
        error: null,
        stories: Array.isArray(stories) ? stories : [],
        music: Array.isArray(music) ? music : [],
        version: info.version || '',
        battery: typeof info.battery === 'number' ? info.battery : -1,
        freeSpace: typeof info.freeSpace === 'number' ? info.freeSpace : null,
        totalSpace: typeof info.totalSpace === 'number' ? info.totalSpace : null,
        locked,
        updatePending: info.updatePending === true,
        latestVersion: update !== null ? update.version : null,
        updateAvailable: info.updatePending !== true && isUpdateAvailable(info.version, update)
      }
    } catch (e) {
      return {...c, online: false, error: e.status === 401 ? 'wifi-bad-code' : 'wifi-unreachable', stories: []}
    }
  }

// Telmi OS consoles reachable over Wi-Fi: saved list, network scan, story transfer.
function mainEventTelmiWifi(mainWindow) {
  const sendConsoles = async () => mainWindow.webContents.send('wifi-consoles-data', await Promise.all(readConsoles().map(probe)))

  let transferTaskRunning = null, transferCancelled = false
  const startTransfer = (host, token, stories) => {
    if (transferCancelled || !stories.length) {
      transferTaskRunning = null
      mainWindow.webContents.send('stories-transfer-wifi-task', '', '', 0, 0)
      return
    }

    const story = stories.shift()
    mainWindow.webContents.send('stories-transfer-wifi-task', story.title, 'initialize', 0, 1)
    mainWindow.webContents.send('stories-transfer-wifi-waiting', stories)

    transferTaskRunning = runProcess(
      mainWindow,
      path.join('Stories', 'StoryTransferWifi.js'),
      [host, token, story.path],
      () => {},
      (message, current, total) => mainWindow.webContents.send('stories-transfer-wifi-task', story.title, message, current, total),
      (error) => mainWindow.webContents.send('stories-transfer-wifi-error', story.title, error),
      () => startTransfer(host, token, stories)
    )
  }

  // Automatic update: every minute, consoles with autoSync get the new versions of the packs they already have
  // (a season pack rebuilt with new episodes, a story updated from a store). Runs while Telmi Sync is open.
  let autoSyncRunning = false
  const autoSync = async () => {
    if (autoSyncRunning || transferTaskRunning !== null) {
      return
    }
    autoSyncRunning = true
    try {
      const local = readStories(getStoriesPath()).stories
      for (const c of readConsoles().filter((x) => x.autoSync === true)) {
        const probed = await probe(c)
        if (!probed.online) {
          continue
        }
        for (const story of compareStories(local, probed.stories).outdated) {
          try {
            await transferStory({...toRemote(c), timeout: 60000}, story.path)
            mainWindow.webContents.send('wifi-autosync-done', c.host, story.title, null)
          } catch (e) {
            mainWindow.webContents.send('wifi-autosync-done', c.host, story.title, e.status === 401 ? 'wifi-bad-code' : 'wifi-unreachable')
            break
          }
        }
      }
    } catch (e) {
      // next round
    }
    autoSyncRunning = false
  }
  setInterval(autoSync, 60000)

  ipcMain.on('wifi-console-autosync', (event, host, enabled) => {
    writeConsoles(readConsoles().map((c) => c.host === host ? {...c, autoSync: enabled === true} : c))
    sendConsoles()
    if (enabled === true) {
      autoSync()
    }
  })

  ipcMain.on('stories-transfer-wifi', (event, host, token, stories) => {
    transferCancelled = false
    startTransfer(host, token, [...stories])
  })

  ipcMain.on('stories-transfer-wifi-cancel', () => {
    transferCancelled = true
    if (transferTaskRunning !== null) {
      transferTaskRunning.process.kill()
    }
  })

  ipcMain.on('wifi-consoles-get', () => sendConsoles())

  ipcMain.on('wifi-consoles-add', async (event, host, token, name) => {
    const parsed = parseHost(host)
    if (parsed === null) {
      return mainWindow.webContents.send('wifi-consoles-add-error', 'wifi-invalid-host')
    }
    const
      key = hostKey(parsed),
      probed = await probe({host: key, token: String(token || '').trim(), name: ''})
    if (!probed.online) {
      return mainWindow.webContents.send('wifi-consoles-add-error', probed.error)
    }
    let finalName = probed.name
    if (typeof name === 'string' && name.trim() !== '') {
      try {
        await setName(toRemote(probed), name.trim())
        finalName = name.trim()
      } catch (e) {
        // keep the console's own name
      }
    }
    writeConsoles([...readConsoles().filter((c) => c.host !== key), {host: key, token: probed.token, name: finalName}])
    mainWindow.webContents.send('wifi-consoles-add-error', null)
    sendConsoles()
  })

  ipcMain.on('wifi-consoles-remove', (event, host) => {
    writeConsoles(readConsoles().filter((c) => c.host !== host))
    sendConsoles()
  })

  let musicTaskRunning = null, musicCancelled = false
  const startMusicTransfer = (host, token, musics) => {
    if (musicCancelled || !musics.length) {
      musicTaskRunning = null
      mainWindow.webContents.send('music-transfer-wifi-task', '', '', 0, 0)
      return
    }
    const m = musics.shift()
    mainWindow.webContents.send('music-transfer-wifi-task', m.title, 'initialize', 0, 1)
    mainWindow.webContents.send('music-transfer-wifi-waiting', musics)
    musicTaskRunning = runProcess(
      mainWindow,
      path.join('Music', 'MusicTransferWifi.js'),
      [host, token, m.id, m.music, String(m.image || '').split('?')[0]],
      () => {},
      (message, current, total) => mainWindow.webContents.send('music-transfer-wifi-task', m.title, message, current, total),
      (error) => mainWindow.webContents.send('music-transfer-wifi-error', m.title, error),
      () => startMusicTransfer(host, token, musics)
    )
  }
  ipcMain.on('music-transfer-wifi', (event, host, token, musics) => {
    musicCancelled = false
    startMusicTransfer(host, token, [...musics])
  })
  ipcMain.on('music-transfer-wifi-cancel', () => {
    musicCancelled = true
    if (musicTaskRunning !== null) {
      musicTaskRunning.process.kill()
    }
  })

  let updateTaskRunning = null
  ipcMain.on('telmios-wifi-update', (event, host, token, name) => {
    mainWindow.webContents.send('telmios-wifi-update-task', name, 'initialize', 0, 1)
    mainWindow.webContents.send('telmios-wifi-update-waiting', [])
    updateTaskRunning = runProcess(
      mainWindow,
      path.join('TelmiOS', 'WifiUpdate.js'),
      [host, token],
      () => {},
      (message, current, total) => mainWindow.webContents.send('telmios-wifi-update-task', name, message, current, total),
      (error) => mainWindow.webContents.send('telmios-wifi-update-error', name, error),
      () => {
        updateTaskRunning = null
        mainWindow.webContents.send('telmios-wifi-update-task', '', '', 0, 0)
        sendConsoles()
      }
    )
  })
  ipcMain.on('telmios-wifi-update-cancel', () => {
    if (updateTaskRunning !== null) {
      updateTaskRunning.process.kill()
    }
  })

  const findConsole = (host) => readConsoles().find((c) => c.host === host)

  ipcMain.on('wifi-console-parameters-get', async (event, host) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      mainWindow.webContents.send('wifi-console-parameters-data', host, await getParameters(toRemote(c)), null)
    } catch (e) {
      mainWindow.webContents.send('wifi-console-parameters-data', host, null, e.status === 401 ? 'wifi-bad-code' : 'wifi-unreachable')
    }
  })

  ipcMain.on('wifi-console-logs-get', async (event, host) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      mainWindow.webContents.send('wifi-console-logs-data', host, await getLogs(toRemote(c)), null)
    } catch (e) {
      mainWindow.webContents.send('wifi-console-logs-data', host, null, e.status === 401 ? 'wifi-bad-code' : 'wifi-unreachable')
    }
  })

  const consoleAction = (channel, action) => ipcMain.on(channel, async (event, host, ...args) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      await action(toRemote(c), ...args)
      mainWindow.webContents.send('wifi-console-action-done', host, channel, null)
    } catch (e) {
      mainWindow.webContents.send('wifi-console-action-done', host, channel, e.status === 401 ? 'wifi-bad-code' : 'wifi-unreachable')
    }
    sendConsoles()
  })

  // Parents' lock, power, deletion of stories / tracks on the console
  consoleAction('wifi-console-lock', (remote, locked) => setParameters(remote, {remoteLock: locked === true}))
  consoleAction('wifi-console-power', (remote, action) => power(remote, action))
  consoleAction('wifi-console-delete', async (remote, paths) => {
    for (const p of paths) {
      await deleteItem(remote, p)
    }
  })

  ipcMain.on('wifi-console-parameters-set', async (event, host, parameters) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      const params = {...parameters}
      if (!/^\d{6}$/.test(String(params.remoteToken || ''))) {
        delete params.remoteToken // empty: keep the current code
      }
      await setParameters(toRemote(c), params)
      // the console uses its new code and name right away: keep them for the next requests
      writeConsoles(readConsoles().map((x) => x.host !== host ? x : {
        ...x,
        token: params.remoteToken || x.token,
        name: String(params.remoteName || '').trim() || x.name
      }))
      mainWindow.webContents.send('wifi-console-parameters-saved', host, null)
      sendConsoles()
    } catch (e) {
      mainWindow.webContents.send('wifi-console-parameters-saved', host, e.status === 401 ? 'wifi-bad-code' : (e.status === 400 ? e.message : 'wifi-unreachable'))
    }
  })

  // Consoles set up from their SD card in Telmi Sync: their code is known, they are added automatically.
  const readPending = () => {
    try {
      return JSON.parse(fs.readFileSync(getStoresPath('wifi-pending.json')).toString('utf8')).pending || []
    } catch (e) {
      return []
    }
  }

  ipcMain.on('wifi-consoles-scan', async () => {
    const
      saved = readConsoles().map((c) => c.host),
      pending = readPending(),
      // last IP reported by consoles set up from their SD card, even outside the computer's own network
      hosts = [...new Set([...pending.map((p) => p.ip).filter((ip) => typeof ip === 'string'), ...candidateHosts(os.networkInterfaces())])],
      errors = {},
      found = (await scanConsoles(hosts, 8080, 1500, 64, errors)).filter((f) => !saved.includes(f.host)),
      remaining = []

    for (const f of found) {
      const p = pending.find((x) => x.name === f.name)
      const probed = p === undefined ? null : await probe({host: f.host, token: p.token, name: f.name})
      if (probed !== null && probed.online) {
        writeConsoles([...readConsoles().filter((c) => c.host !== f.host), {host: f.host, token: p.token, name: f.name}])
      } else {
        remaining.push(f)
      }
    }
    // macOS blocks apps without the "Local Network" permission: every connection fails with EHOSTUNREACH / EPERM
    const blocked = found.length === 0 && ((errors.EHOSTUNREACH || 0) + (errors.EPERM || 0) + (errors.EACCES || 0)) > hosts.length / 2
    mainWindow.webContents.send('wifi-consoles-scan-data', remaining, blocked ? 'wifi-local-network-blocked' : null)
    sendConsoles()
  })
}

export default mainEventTelmiWifi
