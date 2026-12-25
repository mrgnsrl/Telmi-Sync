import * as http from 'http'
import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import * as os from 'os'

// Client for the telmiRemote server embedded in Telmi OS (fork mrgnsrl/Telmi-story-teller, WIFI_REMOTE.md).
// Every request except /api/info is authenticated, either:
//  - signed (paired console): remote.token = 'k1:<client id>:<key hex>', HMAC-SHA-256 over the method, path, query,
//    a single-use nonce given by the console and the SHA-256 of the body;
//  - or with the 6-digit access code of the console in X-Telmi-Token (consoles not paired / older Telmi OS).
// Bodies always carry their SHA-256 (X-Telmi-Sha256): the console checks a file before it replaces anything.

const
  DEFAULT_PORT = 8080,
  ALLOWED_EXTENSIONS = ['.mp3', '.png', '.json', '.txt'],
  // Keys the console accepts in PUT /api/parameters (it rejects the whole request otherwise).
  WRITABLE_PARAMETERS = [
    'audioVolumeStartup', 'audioVolumeMax', 'screenBrightnessStartup', 'screenBrightnessMax',
    'screenOnInactivityTime', 'screenOffInactivityTime', 'musicInactivityTime', 'sleepTimerMinutes',
    'quietHoursStart', 'quietHoursEnd', 'quietHoursVolumeMax',
    'storyDisplayTiles', 'storyDisableNightMode', 'storyDisableTimeline', 'musicDisableRepeatModes', 'debugLogs',
    'wifiSsid', 'wifiPassword', 'remoteName', 'remoteToken', 'bootSplashscreen',
    'speakerProfile', 'remoteLock', 'lockHoursStart', 'lockHoursEnd',
    'quietHoursStartWeekend', 'quietHoursEndWeekend', 'quietHoursStartHoliday', 'quietHoursEndHoliday',
    'lockHoursStartWeekend', 'lockHoursEndWeekend', 'lockHoursStartHoliday', 'lockHoursEndHoliday',
    'dailyLimitMinutes', 'dailyLimitMinutesWeekend', 'dailyLimitMinutesHoliday',
    'wifiMode', 'wifiHoursStart', 'wifiHoursEnd', 'nightLightMinutes', 'settingsCode'
  ],
  EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
  CREDENTIAL_PREFIX = 'k1:',

  makeCredential = (clientId, keyHex) => CREDENTIAL_PREFIX + clientId + ':' + keyHex,
  parseCredential = (token) => {
    const match = /^k1:([a-z0-9-]{4,32}):([0-9a-f]{64})$/.exec(String(token || ''))
    return match === null ? null : {client: match[1], key: Buffer.from(match[2], 'hex')}
  },
  hmacHex = (key, message) => crypto.createHmac('sha256', key).update(message).digest('hex'),
  sha256Hex = (data) => crypto.createHash('sha256').update(data).digest('hex'),
  sha256File = (file) => new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256')
    fs.createReadStream(file).on('error', reject).on('data', (c) => hash.update(c)).on('end', () => resolve(hash.digest('hex')))
  }),

  // Last nonce given by each console (every answer carries a fresh one): host:port -> nonce
  nonces = new Map(),

  parseHost = (input) => {
    const
      value = String(input || '').trim().replace(/^https?:\/\//, '').replace(/\/+$/, ''),
      match = /^([A-Za-z0-9.-]+)(?::(\d{2,5}))?$/.exec(value)
    if (match === null) {
      return null
    }
    return {hostname: match[1], port: match[2] ? parseInt(match[2], 10) : DEFAULT_PORT}
  },

  hostKey = (parsed) => parsed.hostname + (parsed.port === DEFAULT_PORT ? '' : ':' + parsed.port),

  nonceKey = (remote) => remote.hostname + ':' + remote.port,

  rawRequest = (remote, method, apiPath, query, body, bodyLength, bodySha, extraHeaders = {}) => new Promise((resolve, reject) => {
    const
      qs = query ? Object.entries(query).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&') : '',
      credential = parseCredential(remote.token),
      headers = {...extraHeaders}

    if (credential !== null) {
      const nonce = remote.nonce || ''
      nonces.delete(nonceKey(remote))
      headers['X-Telmi-Client'] = credential.client
      headers['X-Telmi-Nonce'] = nonce
      headers['X-Telmi-Signature'] = hmacHex(credential.key, [method, apiPath, qs, nonce, bodySha || EMPTY_SHA256].join('\n'))
    } else if (remote.token) {
      headers['X-Telmi-Token'] = remote.token
    }
    if (body !== undefined) {
      headers['Content-Length'] = bodyLength
      headers['Content-Type'] = 'application/octet-stream'
      if (bodySha) {
        headers['X-Telmi-Sha256'] = bodySha
      }
    }

    const req = http.request(
      {hostname: remote.hostname, port: remote.port, method, path: apiPath + (qs ? '?' + qs : ''), headers, timeout: remote.timeout || 30000},
      (res) => {
        if (typeof res.headers['x-telmi-nonce'] === 'string') {
          nonces.set(nonceKey(remote), res.headers['x-telmi-nonce'])
        }
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => {
          let json = null
          try {
            json = JSON.parse(Buffer.concat(chunks).toString('utf8'))
          } catch (e) {
            json = null
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            return resolve(json)
          }
          const err = new Error((json && json.error) || ('http-' + res.statusCode))
          err.status = res.statusCode
          reject(err)
        })
      }
    )
    req.on('timeout', () => req.destroy(new Error('timeout')))
    req.on('error', reject)
    if (body === undefined) {
      req.end()
    } else if (Buffer.isBuffer(body)) {
      req.end(body)
    } else {
      body.on('error', reject)
      body.pipe(req)
    }
  }),

  /**
   * One API request. body: undefined, a Buffer or () => ReadStream (a function, so that a signed request can be
   * sent again with a fresh nonce). bodySha: SHA-256 of the body (computed for Buffers).
   */
  TRANSFER_MARGIN = 20 * 1024 * 1024,
  FILE_RETRY_DELAYS = [3000, 10000],
  // network failures are tried again; a refusal of the console (wrong code, invalid path, full) is not
  withRetries = async (fn, delays = FILE_RETRY_DELAYS) => {
    for (let k = 0; ; k++) {
      try {
        return await fn()
      } catch (e) {
        if (k >= delays.length || (typeof e.status === 'number' && e.status !== 503)) {
          throw e
        }
        await new Promise((resolve) => setTimeout(resolve, delays[k]))
      }
    }
  },
  request = async (remote, method, apiPath, query, body, bodyLength, bodySha) => {
    const sha = Buffer.isBuffer(body) ? sha256Hex(body) : bodySha
    const send = (r) => rawRequest(r, method, apiPath, query, typeof body === 'function' ? body() : body, bodyLength, sha)
    if (parseCredential(remote.token) === null) {
      return send(remote)
    }
    // signed: nonce of the last answer, or a fresh one from /api/info; once more if it was used meanwhile
    for (let attempt = 0; ; attempt++) {
      let nonce = attempt === 0 ? nonces.get(nonceKey(remote)) : undefined
      if (!nonce) {
        nonce = (await rawRequest({...remote, token: null, timeout: remote.timeout || 4000}, 'GET', '/api/info')).nonce
      }
      try {
        return await send({...remote, nonce})
      } catch (e) {
        if (e.status !== 401 || attempt > 0) {
          throw e
        }
      }
    }
  },

  getInfo = (remote) => request({...remote, token: null, timeout: remote.timeout || 1500}, 'GET', '/api/info'),
  listStories = (remote) => request(remote, 'GET', '/api/stories'),
  getParameters = (remote) => request(remote, 'GET', '/api/parameters'),
  setParameters = (remote, params) => {
    const body = Buffer.from(JSON.stringify(Object.fromEntries(
      Object.entries(params).filter(([k, v]) => WRITABLE_PARAMETERS.includes(k) && v !== undefined && v !== null)
    )))
    return request(remote, 'PUT', '/api/parameters', null, body, body.length)
  },
  // Console clock = local wall time (Telmi OS has no time zone); used by quiet hours.
  setTime = (remote, date = new Date()) => request(remote, 'PUT', '/api/time', {
    epoch: Math.floor(date.getTime() / 1000),
    offset: -date.getTimezoneOffset()
  }),
  setName = (remote, name) => request(remote, 'PUT', '/api/name', {name}),
  deleteItem = (remote, relPath) => request(remote, 'DELETE', '/api/item', {path: relPath}),
  // files already received in Stories/.<name>.partial: [{path, size}] (telmiRemote >= 5)
  listReceived = (remote, relPath) => request(remote, 'GET', '/api/files', {path: relPath}),
  uploadFile = async (remote, relPath, localFile) =>
    request(remote, 'PUT', '/api/upload', {path: relPath}, () => fs.createReadStream(localFile), fs.statSync(localFile).size, await sha256File(localFile)),
  uploadVoice = (remote, id, localFile) => uploadFile(remote, 'Voice/' + id + '.mp3', localFile),
  getStats = (remote) => request(remote, 'GET', '/api/stats'),
  // [['2026-12-19', '2027-01-03'], ...]: first and last day off
  setHolidays = (remote, ranges) => {
    const body = Buffer.from(JSON.stringify(ranges))
    return request(remote, 'PUT', '/api/holidays', null, body, body.length)
  },

  // Pairing: the console shows a code, the parent types it here; the key is derived on both sides, never sent.
  pairStart = (remote) => rawRequest({...remote, token: null}, 'POST', '/api/pair/start'),
  pairFinish = async (remote, clientId, code, pairNonce) => {
    const
      digits = String(code || '').replace(/\D/g, ''),
      proof = hmacHex(digits, 'pair|' + pairNonce + '|' + clientId)
    const result = await rawRequest({...remote, token: null}, 'POST', '/api/pair/finish', {client: clientId}, undefined, 0, null, {'X-Telmi-Proof': proof})
    return {consoleId: result && result.id, credential: makeCredential(clientId, hmacHex(digits, 'key|' + pairNonce + '|' + clientId))}
  },

  power = (remote, action) => request(remote, 'PUT', '/api/power', {action}),
  getLogs = (remote) => request(remote, 'GET', '/api/logs'),
  listMusic = (remote) => request(remote, 'GET', '/api/list', {type: 'music'}),

  // Sends one track (Artist_Album_Track_Title.mp3 + its .png cover) to the console Music folder.
  transferMusic = async (remote, id, mp3Path, pngPath) => {
    if (pngPath && fs.existsSync(pngPath)) {
      await withRetries(() => uploadFile(remote, 'Music/' + id + '.png', pngPath))
    }
    await withRetries(() => uploadFile(remote, 'Music/' + id + '.mp3', mp3Path))
  },

  // Local tracks missing on the console (remote: file names from GET /api/list?type=music).
  missingMusic = (localMusic, remoteFiles) => {
    const remote = new Set((remoteFiles || []).filter((f) => f.toLowerCase().endsWith('.mp3')).map((f) => f.slice(0, -4)))
    return localMusic.filter((m) => !remote.has(m.id))
  },

  clearUpdate = (remote) => request(remote, 'DELETE', '/api/update'),
  commitUpdate = (remote, files) => {
    const body = Buffer.from(JSON.stringify({files}))
    return request(remote, 'PUT', '/api/update/commit', null, body, body.length)
  },

  // Every file of a folder, paths relative to it (posix separators).
  listFilesRecursive = (dir) => fs.readdirSync(dir, {encoding: 'utf8', recursive: true})
    .filter((f) => fs.statSync(path.join(dir, f)).isFile())
    .map((f) => f.split(path.sep).join('/')),

  /**
   * Sends an extracted Telmi OS update (autorun.inf + .tmp_update/...) to the console.
   * The console keeps it aside and installs it at its next boot, only if every file arrived complete.
   */
  sendTelmiOSUpdate = async (remote, updateDir, onProgress = () => {}) => {
    const files = listFilesRecursive(updateDir)
    if (!files.includes('.tmp_update/runtime.sh')) {
      throw new Error('not-a-telmios-update')
    }
    await clearUpdate(remote)
    let i = 0
    for (const file of files) {
      onProgress(i++, files.length)
      await uploadFile(remote, 'Update/' + file, path.join(updateDir, file))
    }
    await commitUpdate(remote, files.map((f) => ({path: f, size: fs.statSync(path.join(updateDir, f)).size})))
    return files.length
  },

  // Files of a story folder accepted by the console, relative to the folder, posix separators.
  listStoryFiles = (storyPath) => fs.readdirSync(storyPath, {encoding: 'utf8', recursive: true})
    .filter((f) => fs.statSync(path.join(storyPath, f)).isFile() && ALLOWED_EXTENSIONS.includes(path.extname(f).toLowerCase()))
    .map((f) => f.split(path.sep).join('/')),

  // Replaces the story on the console. onProgress(current, total) is called before each file.
  // telmiRemote >= 4: uploaded under a hidden name (".name.partial") then put in place in one move, so a transfer cut
  // in the middle never leaves a broken story nor removes the previous version. The free space is checked first:
  // without room for both versions, the previous one is removed before sending.
  // telmiRemote >= 5: a transfer cut earlier resumes, the files already received (listed with their size) are skipped.
  // Each file is tried 3 times (a Wi-Fi blip, the console busy for a moment) before giving up.
  // The story already on the console in an older version, and patch.json (Processes/Store/StoreRepair.js) lists
  // the files changed since: only those are sent (its folder renamed first when the name changed, metadata.json last
  // so a cut transfer leaves the old version number and is done again). null when a full transfer is needed.
  patchStory = async (remote, storyPath, onProgress) => {
    let patch = null, local = null
    try {
      patch = JSON.parse(fs.readFileSync(path.join(storyPath, 'patch.json')).toString('utf8'))
      local = JSON.parse(fs.readFileSync(path.join(storyPath, 'metadata.json')).toString('utf8'))
    } catch (e) {
      return null
    }
    if (!patch || !Array.isArray(patch.files) || typeof patch.fromVersion !== 'number' || !local || !local.uuid) {
      return null
    }
    let stories = []
    try {
      stories = await listStories(remote)
    } catch (e) {
      return null
    }
    const there = (Array.isArray(stories) ? stories : []).find((st) => st.uuid === local.uuid)
    if (!there || typeof there.version !== 'number' || there.version < patch.fromVersion || there.version >= (local.version || 0)) {
      return null
    }
    const name = path.basename(storyPath), finalRel = 'Stories/' + name
    if (there.dir && there.dir !== name) {
      await request(remote, 'PUT', '/api/move', {from: 'Stories/' + there.dir, to: finalRel})
    }
    const files = [...patch.files.filter((f) => f !== 'metadata.json' && fs.existsSync(path.join(storyPath, f))), 'metadata.json']
    let i = 0
    for (const file of files) {
      onProgress(i++, files.length)
      await withRetries(() => uploadFile(remote, finalRel + '/' + file, path.join(storyPath, file)))
    }
    return files.length
  },

  // other folders of the same story on the console (its title, so its folder name, changed): removed
  removeOtherCopies = async (remote, storyPath) => {
    try {
      const uuid = JSON.parse(fs.readFileSync(path.join(storyPath, 'metadata.json')).toString('utf8')).uuid
      const name = path.basename(storyPath)
      for (const st of (await listStories(remote)) || []) {
        if (uuid && st.uuid === uuid && st.dir && st.dir !== name) {
          await deleteItem(remote, 'Stories/' + st.dir)
        }
      }
    } catch (e) {
      // older console or offline: left as it is
    }
  },

  transferStory = async (remote, storyPath, onProgress = () => {}) => {
    const patched = await patchStory(remote, storyPath, onProgress).catch(() => null)
    if (patched !== null) {
      return patched
    }
    const
      name = path.basename(storyPath),
      files = listStoryFiles(storyPath),
      needed = files.reduce((acc, f) => acc + fs.statSync(path.join(storyPath, f)).size, 0),
      finalRel = 'Stories/' + name,
      partialRel = 'Stories/.' + name + '.partial',
      removeIfThere = async (rel) => {
        try {
          await deleteItem(remote, rel)
        } catch (e) {
          if (e.status !== 404) {
            throw e
          }
        }
      },
      freeSpace = async () => {
        try {
          const info = await getInfo(remote)
          return {
            atomic: (info.telmiRemote || 0) >= 4,
            resumable: (info.telmiRemote || 0) >= 5,
            free: typeof info.freeSpace === 'number' ? info.freeSpace : Infinity
          }
        } catch (e) {
          return {atomic: false, resumable: false, free: Infinity}
        }
      }
    // which version of the story is being sent: files left by a cut transfer of another version (an updated pack,
    // same file names, maybe the same sizes) must not be taken for this one
    const
      versionId = crypto.createHash('sha1')
        .update(files.map((f) => {
          const st = fs.statSync(path.join(storyPath, f))
          return f + ':' + st.size + ':' + Math.round(st.mtimeMs)
        }).join('|'))
        .digest('hex').slice(0, 16),
      marker = 'transfer-' + versionId + '.txt' // .txt: one of the types the console accepts
    let {atomic, resumable, free} = await freeSpace(), received = new Map()
    if (resumable) {
      try {
        received = new Map((await listReceived(remote, partialRel)).map((f) => [f.path, f.size]))
      } catch (e) {
        received = new Map()
      }
      if (received.size && !received.has(marker)) {
        await removeIfThere(partialRel) // another version: started over
        received = new Map()
      }
    } else if (atomic) {
      await removeIfThere(partialRel) // left by a transfer cut earlier, cannot be resumed
    }
    const alreadyThere = [...received.values()].reduce((acc, size) => acc + size, 0)
    free += alreadyThere
    if (free < needed + TRANSFER_MARGIN) {
      await removeIfThere(finalRel)
      free = (await freeSpace()).free
      if (free < needed + TRANSFER_MARGIN) {
        throw Object.assign(new Error('disk-full-error : console, ' + Math.ceil(needed / 1e6) + ' MB needed, ' + Math.floor(free / 1e6) + ' MB free'), {local: true})
      }
    } else if (!atomic) {
      await removeIfThere(finalRel)
    }
    const target = atomic ? partialRel : finalRel
    if (resumable && !received.has(marker)) {
      const empty = path.join(os.tmpdir(), marker)
      fs.writeFileSync(empty, '')
      await withRetries(() => uploadFile(remote, partialRel + '/' + marker, empty))
      fs.rmSync(empty, {force: true})
    }
    let i = 0
    for (const file of files) {
      onProgress(i++, files.length)
      const local = path.join(storyPath, file)
      if (received.get(file) === fs.statSync(local).size) {
        continue // received before the cut (uploads are checked and renamed on the console: complete)
      }
      await withRetries(() => uploadFile(remote, target + '/' + file, local))
    }
    if (atomic) {
      // (the empty marker file stays in the story folder: harmless, the console API only deletes whole stories)
      await request(remote, 'PUT', '/api/move', {from: partialRel, to: finalRel})
    }
    await removeOtherCopies(remote, storyPath)
    return files.length
  },

  // Every address of the /24 networks the computer is on.
  candidateHosts = (interfaces) => {
    const hosts = []
    Object.values(interfaces).flat().forEach((i) => {
      if (!i || i.family !== 'IPv4' || i.internal) {
        return
      }
      const p = i.address.split('.')
      for (let n = 1; n < 255; n++) {
        const host = p[0] + '.' + p[1] + '.' + p[2] + '.' + n
        if (host !== i.address && !hosts.includes(host)) {
          hosts.push(host)
        }
      }
    })
    return hosts
  },

  // Probes the public /api/info of each host, in parallel batches.
  // errors (optional): filled with the network error codes met, to tell "nothing there" from "blocked"
  scanConsoles = async (hosts, port = DEFAULT_PORT, timeout = 1500, batch = 64, errors = null) => {
    const found = []
    for (let i = 0; i < hosts.length; i += batch) {
      await Promise.all(hosts.slice(i, i + batch).map(async (hostname) => {
        try {
          const info = await getInfo({hostname, port, timeout})
          if (info && info.telmiRemote) {
            found.push({host: hostKey({hostname, port}), name: info.name || hostname, id: info.id || null})
          }
        } catch (e) {
          // nothing listening there
          if (errors !== null && e.code) {
            errors[e.code] = (errors[e.code] || 0) + 1
          }
        }
      }))
    }
    return found
  },

  // Local packs vs console (GET /api/stories), matched on uuid; outdated = lower version on the console.
  // The same pack can be on the console under another id: built again since (a podcast followed after its packs
  // were made by hand, a pack rebuilt from scratch), or copied by another way. Recognised by its title, or by its
  // podcast and season label; such a pack is not offered again ("elsewhere"), its version cannot be compared.
  normalizePackTitle = (title) => String(title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
  packKeys = (s) => [
    s.uuid ? 'id:' + s.uuid : null,
    normalizePackTitle(s.title) !== '' ? 'title:' + normalizePackTitle(s.title) : null,
    s.series && s.seasonLabel ? 'season:' + normalizePackTitle(s.series) + '|' + normalizePackTitle(s.seasonLabel) : null
  ].filter((k) => k !== null),
  compareStories = (localStories, remoteStories) => {
    const
      versions = new Map((remoteStories || []).filter((s) => s.uuid).map((s) => [s.uuid, s.version || 0])),
      remoteKeys = new Set((remoteStories || []).flatMap(packKeys)),
      result = {upToDate: [], outdated: [], missing: [], elsewhere: []}
    localStories.forEach((s) => {
      if (versions.has(s.uuid)) {
        result[versions.get(s.uuid) < (s.version || 0) ? 'outdated' : 'upToDate'].push(s)
      } else if (packKeys(s).some((k) => remoteKeys.has(k))) {
        result.elsewhere.push(s)
      } else {
        result.missing.push(s)
      }
    })
    return result
  }

export {
  DEFAULT_PORT,
  packKeys,
  makeCredential,
  parseCredential,
  uploadVoice,
  getStats,
  setHolidays,
  pairStart,
  pairFinish,
  ALLOWED_EXTENSIONS,
  WRITABLE_PARAMETERS,
  parseHost,
  hostKey,
  getInfo,
  listStories,
  getParameters,
  setParameters,
  setName,
  setTime,
  deleteItem,
  uploadFile,
  listStoryFiles,
  transferStory,
  listMusic,
  getLogs,
  power,
  transferMusic,
  missingMusic,
  clearUpdate,
  commitUpdate,
  sendTelmiOSUpdate,
  candidateHosts,
  scanConsoles,
  compareStories
}
