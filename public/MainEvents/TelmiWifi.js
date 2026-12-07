import {ipcMain} from 'electron'
import {wifiFailure} from './Helpers/ErrorMessages.js'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import runProcess from './Processes/RunProcess.js'
import {getStoresPath, getStoriesPath} from './Helpers/AppPaths.js'
import {readStories} from './Helpers/Stories.js'
import {getLatestTelmiOSUpdate} from './Helpers/ForkReleases.js'
import {isNewerVersion, versionStringToObject} from './Helpers/Version.js'
import {candidateHosts, compareStories, transferStory, deleteItem, getInfo, getLogs, getParameters, power, hostKey, listMusic, listStories, parseHost, scanConsoles, setName, setParameters, setTime, getStats, setHolidays, uploadVoice, pairStart, pairFinish} from './Helpers/TelmiRemote.js'
import {getClientId} from './Helpers/TelmiClient.js'
import {getHolidays} from './Helpers/SchoolHolidays.js'
import {readVoices} from './Helpers/ConsoleVoices.js'
import {VOICES_VERSION} from './Helpers/ConsoleVoicesTexts.js'
import {logger} from './Helpers/Logs.js'
import {readJson, writeJson} from './Helpers/JsonFiles.js'

const log = logger('wifi')

const CONSOLES_FILE = 'wifi-consoles.json'

const
  readConsoles = () => {
    const data = readJson(getStoresPath(CONSOLES_FILE), null, (aside) => log.error('Unreadable file kept aside: ' + aside))
    return data && Array.isArray(data.consoles) ? data.consoles : []
  },
  writeConsoles = (consoles) => writeJson(getStoresPath(CONSOLES_FILE), {consoles}),
  // paired consoles sign their requests (credential), the others use their 6-digit code
  credentialOf = (c) => c.credential || c.token,
  toRemote = (c) => ({...parseHost(c.host), token: credentialOf(c), timeout: 4000}),
  errorOf = (c, e) => e && e.status === 401 ? (c && c.credential ? 'wifi-bad-pairing' : 'wifi-bad-code') : (e && e.local === true ? wifiFailure(e) : 'wifi-unreachable'),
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
        consoleId: info.id || c.consoleId || null,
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
        updateRolledBack: info.updateRolledBack === true,
        paired: typeof c.credential === 'string',
        pairingSupported: info.pairing === true,
        latestVersion: update !== null ? update.version : null,
        updateAvailable: info.updatePending !== true && isUpdateAvailable(info.version, update)
      }
    } catch (e) {
      return {...c, online: false, error: errorOf(c, e), stories: []}
    }
  }

// Telmi OS consoles reachable over Wi-Fi: saved list, network scan, story transfer.
function mainEventTelmiWifi(mainWindow) {
  const sendConsoles = async () => mainWindow.webContents.send('wifi-consoles-data', await Promise.all(readConsoles().map(probe)))
  const findConsole = (host) => readConsoles().find((c) => c.host === host)
  // the renderer knows the code of a console, not its pairing key: resolved here
  const credentialFor = (host, token) => {
    const c = findConsole(host)
    return c !== undefined ? credentialOf(c) : token
  }

  // Spoken messages (battery, daily limit, favorites), generated once with Piper then sent to every console
  let voicesRunning = false
  const generateVoices = () => {
    if (voicesRunning) {
      return
    }
    voicesRunning = true
    runProcess(mainWindow, path.join('TelmiOS', 'ConsoleVoices.js'), [], () => {}, () => {}, () => {}, () => {
      voicesRunning = false
    })
  }

  // Background care of the consoles: school holidays of the chosen zone and spoken messages, kept up to date.
  const holidaysSent = new Map() // host -> day
  const maintain = async (c, info) => {
    if (!info || info.telmiRemote < 3) {
      return
    }
    const remote = {...toRemote(c), timeout: 30000}, today = new Date().toDateString()
    if (c.holidaysZone && holidaysSent.get(c.host) !== today) {
      const ranges = await getHolidays(c.holidaysZone)
      if (ranges !== null) {
        await setHolidays(remote, ranges)
        holidaysSent.set(c.host, today)
      }
    }
    if (c.voicesVersion !== VOICES_VERSION) {
      const voices = readVoices()
      if (voices === null) {
        return generateVoices()
      }
      for (const v of voices) {
        await uploadVoice(remote, v.id, v.file)
      }
      writeConsoles(readConsoles().map((x) => x.host === c.host ? {...x, voicesVersion: VOICES_VERSION} : x))
    }
  }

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
    // never while something else talks to a console (a Telmi OS update restarts it)
    if (autoSyncRunning || transferTaskRunning !== null || musicTaskRunning !== null || updateTaskRunning !== null) {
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
        // outdated packs, plus the new packs of followed podcasts not sent to this console yet
        let autoPacks = []
        try {
          autoPacks = JSON.parse(fs.readFileSync(getStoresPath('podcast-auto-packs.json')).toString('utf8')).uuids || []
        } catch (e) {
          autoPacks = []
        }
        const
          cmp = compareStories(local, probed.stories),
          sent = Array.isArray(c.autoSent) ? c.autoSent : [],
          newPacks = cmp.missing.filter((st) => autoPacks.includes(st.uuid) && !sent.includes(st.uuid))
        for (const story of [...cmp.outdated, ...newPacks]) {
          try {
            await transferStory({...toRemote(c), timeout: 60000}, story.path)
            if (newPacks.includes(story)) {
              // sent once: a pack the parent deletes from the console is not sent again
              writeConsoles(readConsoles().map((x) => x.host === c.host ? {...x, autoSent: [...(x.autoSent || []), story.uuid]} : x))
            }
            mainWindow.webContents.send('wifi-autosync-done', c.host, story.title, null)
          } catch (e) {
            log.error('Automatic update of ' + (c.name || c.host) + ' failed for ' + story.title + ': ' + wifiFailure(e))
            mainWindow.webContents.send('wifi-autosync-done', c.host, story.title, errorOf(c, e))
            break
          }
        }
      }
      for (const c of readConsoles()) {
        try {
          await maintain(c, await getInfo(toRemote(c)))
        } catch (e) {
          // offline or older Telmi OS: next round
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
    startTransfer(host, credentialFor(host, token), [...stories])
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
    startMusicTransfer(host, credentialFor(host, token), [...musics])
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
      [host, credentialFor(host, token)],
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

  ipcMain.on('wifi-console-parameters-get', async (event, host) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      const params = await getParameters(toRemote(c))
      mainWindow.webContents.send('wifi-console-parameters-data', host, {...params, holidaysZone: c.holidaysZone || ''}, null)
    } catch (e) {
      mainWindow.webContents.send('wifi-console-parameters-data', host, null, errorOf(c, e))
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
      mainWindow.webContents.send('wifi-console-logs-data', host, null, errorOf(c, e))
    }
  })

  // Listening statistics of a console (dashboard)
  ipcMain.on('wifi-console-stats-get', async (event, host) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      mainWindow.webContents.send('wifi-console-stats-data', host, await getStats(toRemote(c)), null)
    } catch (e) {
      mainWindow.webContents.send('wifi-console-stats-data', host, null, errorOf(c, e))
    }
  })

  // Pairing: the console shows a code for 2 minutes, the parent types it, both sides derive the key.
  const pairings = new Map() // host -> pairNonce
  ipcMain.on('wifi-console-pair-start', async (event, host) => {
    const c = findConsole(host)
    try {
      const {pairNonce} = await pairStart(toRemote(c || {host}))
      pairings.set(host, pairNonce)
      mainWindow.webContents.send('wifi-console-pair-started', host, null)
    } catch (e) {
      mainWindow.webContents.send('wifi-console-pair-started', host, e.status === 404 ? 'wifi-pair-unsupported' : 'wifi-unreachable')
    }
  })
  ipcMain.on('wifi-console-pair-finish', async (event, host, code) => {
    try {
      if (!pairings.has(host)) {
        throw Object.assign(new Error('no pairing'), {status: 409})
      }
      const {credential} = await pairFinish(toRemote(findConsole(host) || {host}), getClientId(), code, pairings.get(host))
      pairings.delete(host)
      const info = await getInfo(toRemote({host}))
      const existing = findConsole(host)
      writeConsoles([
        ...readConsoles().filter((x) => x.host !== host),
        {...(existing || {host, token: ''}), name: (existing && existing.name) || info.name || host, credential}
      ])
      log.info('Console paired: ' + host)
      mainWindow.webContents.send('wifi-console-pair-done', host, null)
      sendConsoles()
    } catch (e) {
      if (e.status !== 401) {
        pairings.delete(host)
      }
      mainWindow.webContents.send('wifi-console-pair-done', host, e.status === 401 ? 'wifi-pair-bad-code' : (e.status === 409 ? 'wifi-pair-expired' : 'wifi-unreachable'))
    }
  })

  const consoleAction = (channel, action) => ipcMain.on(channel, async (event, host, ...args) => {
    const c = findConsole(host)
    try {
      if (c === undefined) {
        throw new Error('not found')
      }
      await action(toRemote(c), ...args)
      log.info(channel + ' done on ' + (c.name || host))
      mainWindow.webContents.send('wifi-console-action-done', host, channel, null)
    } catch (e) {
      log.error(channel + ' failed on ' + host + ': ' + wifiFailure(e))
      mainWindow.webContents.send('wifi-console-action-done', host, channel, errorOf(c, e))
    }
    sendConsoles()
  })

  // Parents' lock, power, deletion of stories / tracks on the console
  consoleAction('wifi-console-lock', (remote, locked) => setParameters(remote, {remoteLock: locked === true}))
  consoleAction('wifi-console-power', (remote, action) => power(remote, action))
  // Deleting a story folder on the SD card can take several seconds (FAT, sync): long timeout, and one failure
  // does not stop the others (it used to stop after the first slow folder, so only 1 or 2 stories went).
  consoleAction('wifi-console-delete', async (remote, paths) => {
    let lastError = null
    for (const p of paths) {
      try {
        await deleteItem({...remote, timeout: 120000}, p)
      } catch (e) {
        if (e.status !== 404) {
          lastError = e
        }
      }
    }
    if (lastError !== null) {
      throw lastError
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
      // school holidays zone: kept by Telmi Sync, which sends the calendar (Saves/.holidays)
      const zone = typeof params.holidaysZone === 'string' ? params.holidaysZone : (c.holidaysZone || '')
      delete params.holidaysZone
      await setParameters(toRemote(c), params)
      if (zone !== '') {
        const ranges = await getHolidays(zone)
        if (ranges !== null) {
          await setHolidays(toRemote(c), ranges)
          holidaysSent.set(host, new Date().toDateString())
        }
      } else if (c.holidaysZone) {
        await setHolidays(toRemote(c), [])
      }
      // the console uses its new code and name right away: keep them for the next requests
      writeConsoles(readConsoles().map((x) => x.host !== host ? x : {
        ...x,
        token: params.remoteToken || x.token,
        name: String(params.remoteName || '').trim() || x.name,
        holidaysZone: zone
      }))
      mainWindow.webContents.send('wifi-console-parameters-saved', host, null)
      sendConsoles()
    } catch (e) {
      mainWindow.webContents.send('wifi-console-parameters-saved', host, e.status === 400 ? e.message : errorOf(c, e))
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

  // Looks for the consoles on the network: new ones (set up from their SD card) are added, and saved ones whose
  // address changed (new IP given by the box) are found again by their id or their name.
  let discovering = false
  const discover = async (manual) => {
    if (discovering) {
      return
    }
    discovering = true
    try {
      const
        saved = readConsoles(),
        pending = readPending(),
        hosts = [...new Set([
          ...pending.map((p) => p.ip).filter((ip) => typeof ip === 'string'),
          ...candidateHosts(os.networkInterfaces())
        ])],
        errors = {},
        found = await scanConsoles(hosts, 8080, 1500, 64, errors),
        remaining = []
      let changed = false

      for (const f of found) {
        const current = readConsoles()
        if (current.some((c) => c.host === f.host)) {
          // already known at this address: remember its id for later moves
          if (f.id && current.some((c) => c.host === f.host && c.consoleId !== f.id)) {
            writeConsoles(current.map((c) => c.host === f.host ? {...c, consoleId: f.id} : c))
          }
          continue
        }
        // a saved console that moved: same id, or the only one with that name
        const sameName = current.filter((c) => c.name === f.name)
        const moved = current.find((c) => f.id && c.consoleId === f.id) || (sameName.length === 1 && !found.some((x) => x.host === sameName[0].host) ? sameName[0] : undefined)
        if (moved !== undefined) {
          writeConsoles(current.map((c) => c.host === moved.host ? {...c, host: f.host, consoleId: f.id || c.consoleId} : c))
          log.info('Console ' + (moved.name || moved.host) + ' found again at a new address: ' + f.host)
          changed = true
          continue
        }
        const p = pending.find((x) => x.name === f.name)
        const probed = p === undefined ? null : await probe({host: f.host, token: p.token, credential: p.credential, name: f.name})
        if (probed !== null && probed.online) {
          writeConsoles([...readConsoles().filter((c) => c.host !== f.host), {
            host: f.host, token: p.token, name: f.name, consoleId: f.id || null, ...(p.credential ? {credential: p.credential} : {})
          }])
          log.info('Console added (set up from its SD card): ' + f.name + ' at ' + f.host)
          changed = true
        } else {
          remaining.push(f)
        }
      }
      if (manual) {
        // macOS blocks apps without the "Local Network" permission: every connection fails with EHOSTUNREACH / EPERM
        const blocked = found.length === 0 && ((errors.EHOSTUNREACH || 0) + (errors.EPERM || 0) + (errors.EACCES || 0)) > hosts.length / 2
        mainWindow.webContents.send('wifi-consoles-scan-data', remaining.filter((f) => !saved.some((c) => c.host === f.host)), blocked ? 'wifi-local-network-blocked' : null)
      }
      if (changed || manual) {
        sendConsoles()
      }
    } finally {
      discovering = false
    }
  }

  ipcMain.on('wifi-consoles-scan', () => discover(true))

  // In the background: every 30 s each saved console is asked once (GET /api/info); if one does not answer,
  // or none is saved yet, the network is searched (at most every 2 minutes).
  let lastSearch = 0
  const watch = async () => {
    if (transferTaskRunning !== null) {
      return
    }
    const consoles = readConsoles()
    const answers = await Promise.all(consoles.map(async (c) => {
      try {
        await getInfo({...parseHost(c.host), timeout: 2000})
        return true
      } catch (e) {
        return false
      }
    }))
    if ((answers.includes(false) || !consoles.length) && Date.now() - lastSearch > 120000) {
      lastSearch = Date.now()
      await discover(false)
    }
  }
  setTimeout(watch, 5000)
  setInterval(watch, 30000)
}

export default mainEventTelmiWifi
