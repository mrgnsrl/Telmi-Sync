import test from 'node:test'
import assert from 'node:assert/strict'
import * as http from 'http'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import {parseHost, transferStory, getParameters, setParameters, listStoryFiles, scanConsoles, candidateHosts, compareStories, getInfo} from '../public/MainEvents/Helpers/TelmiRemote.js'

const mockConsole = (token) => {
  const files = new Map()
  let params = {audioVolumeMax: 0.6}
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    const send = (code, obj) => { res.writeHead(code, {'Content-Type': 'application/json'}); res.end(JSON.stringify(obj)) }
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      if (url.pathname === '/api/info') return send(200, {telmiRemote: 1, name: 'Salon'})
      if (req.headers['x-telmi-token'] !== token) return send(401, {error: 'bad access code'})
      const body = Buffer.concat(chunks)
      if (url.pathname === '/api/parameters' && req.method === 'GET') return send(200, params)
      if (url.pathname === '/api/parameters' && req.method === 'PUT') { params = {...params, ...JSON.parse(body)}; return send(200, {ok: true}) }
      if (url.pathname === '/api/upload' && !/\.(mp3|png|json|txt)$/i.test(url.searchParams.get('path'))) return send(400, {error: 'invalid path'}) // as the console
      if (url.pathname === '/api/upload') { files.set(url.searchParams.get('path'), body); return send(200, {ok: true}) }
      if (url.pathname === '/api/item' && req.method === 'DELETE') {
        const p = url.searchParams.get('path'), keys = [...files.keys()].filter((k) => k.startsWith(p + '/'))
        if (!keys.length) return send(404, {error: 'not found'})
        keys.forEach((k) => files.delete(k))
        return send(200, {ok: true})
      }
      send(404, {error: 'nf'})
    })
  })
  return {server, files}
}
const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(server.address().port)))
const close = (server) => { server.closeAllConnections(); server.close() }

test('parseHost', () => {
  assert.deepEqual(parseHost('192.168.1.20'), {hostname: '192.168.1.20', port: 8080})
  assert.deepEqual(parseHost('http://telmi.local:9000/'), {hostname: 'telmi.local', port: 9000})
  assert.equal(parseHost('bad host!'), null)
})

test('transferStory uploads allowed files and replaces the previous copy', async () => {
  const {server, files} = mockConsole('123456'), port = await listen(server)
  const story = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'story-')), 'MonHistoire')
  fs.mkdirSync(path.join(story, 'audios'), {recursive: true})
  fs.writeFileSync(path.join(story, 'nodes.json'), '{}')
  fs.writeFileSync(path.join(story, 'audios', 'a.mp3'), Buffer.alloc(100000, 1))
  fs.writeFileSync(path.join(story, '.DS_Store'), 'x')
  files.set('Stories/MonHistoire/old.mp3', Buffer.from('old'))
  const progress = []
  const n = await transferStory({hostname: '127.0.0.1', port, token: '123456'}, story, (c, t) => progress.push([c, t]))
  assert.equal(n, 2)
  assert.deepEqual([...files.keys()].sort(), ['Stories/MonHistoire/audios/a.mp3', 'Stories/MonHistoire/nodes.json'])
  assert.equal(files.get('Stories/MonHistoire/audios/a.mp3').length, 100000)
  assert.equal(progress.length, 2)
  assert.deepEqual(listStoryFiles(story).sort(), ['audios/a.mp3', 'nodes.json'])
  close(server)
})

test('parameters round trip, wrong code, public info', async () => {
  const {server} = mockConsole('654321'), port = await listen(server)
  const remote = {hostname: '127.0.0.1', port, token: '654321'}
  await setParameters(remote, {sleepTimerMinutes: 30})
  assert.deepEqual(await getParameters(remote), {audioVolumeMax: 0.6, sleepTimerMinutes: 30})
  await assert.rejects(getParameters({...remote, token: '000000'}), (e) => e.status === 401)
  assert.equal((await getInfo({hostname: '127.0.0.1', port})).name, 'Salon')
  const found = await scanConsoles(['127.0.0.1'], port, 500)
  assert.equal(found[0].name, 'Salon')
  close(server)
})

test('candidateHosts and compareStories', () => {
  const hosts = candidateHosts({en0: [{family: 'IPv4', internal: false, address: '192.168.1.10'}, {family: 'IPv4', internal: true, address: '127.0.0.1'}]})
  assert.equal(hosts.length, 253)
  assert.equal(hosts.includes('192.168.1.10'), false)
  const r = compareStories([{uuid: 'a', version: 2}, {uuid: 'b', version: 1}, {uuid: 'c', version: 0}], [{uuid: 'a', version: 1}, {uuid: 'b', version: 1}, {dir: 'x'}])
  assert.deepEqual([r.outdated, r.upToDate, r.missing].map((l) => l.map((s) => s.uuid)), [['a'], ['b'], ['c']])
})

test('compareStories: a pack already on the console under another id is not offered again', () => {
  const local = [
    {uuid: 'n1', version: 3, title: 'Les Odyssées - Saison 1', series: 'Les Odyssées', seasonLabel: 'S01'},
    {uuid: 'n2', version: 1, title: 'Les Odyssées 2024', series: 'Les Odyssées', seasonLabel: 'S02'},
    {uuid: 'n3', version: 1, title: 'Les Odyssées - Saison 3', series: 'Les Odyssées', seasonLabel: 'S03'}
  ]
  const remote = [
    {uuid: 'o1', version: 1, title: 'LES ODYSSEES – saison 1'},
    {uuid: 'o2', version: 1, title: 'Les Odyssées (saison 2)', series: 'Les Odyssées', seasonLabel: 'S02'}
  ]
  const r = compareStories(local, remote)
  assert.deepEqual(r.elsewhere.map((s) => s.uuid), ['n1', 'n2'])
  assert.deepEqual(r.missing.map((s) => s.uuid), ['n3'])
})

test('setParameters sends only the keys the console accepts', async () => {
  const {setParameters: set} = await import('../public/MainEvents/Helpers/TelmiRemote.js')
  let received = null
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => { received = JSON.parse(Buffer.concat(chunks)); res.end('{"ok":true}') })
  })
  const port = await listen(server)
  await set({hostname: '127.0.0.1', port, token: '1'}, {sleepTimerMinutes: 30, directory: '/x', systemAudioVolumeMax: 25})
  assert.deepEqual(received, {sleepTimerMinutes: 30})
  close(server)
})

test('sendTelmiOSUpdate clears, uploads under Update/ then commits the file list', async () => {
  const {sendTelmiOSUpdate} = await import('../public/MainEvents/Helpers/TelmiRemote.js')
  const calls = []
  const server = http.createServer((req, res) => {
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const u = new URL(req.url, 'http://x')
      calls.push([req.method, u.pathname, u.searchParams.get('path'), Buffer.concat(chunks).toString()])
      res.end('{"ok":true}')
    })
  })
  const port = await listen(server)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'))
  fs.mkdirSync(path.join(dir, '.tmp_update', 'bin'), {recursive: true})
  fs.writeFileSync(path.join(dir, '.tmp_update', 'runtime.sh'), '#!/bin/sh')
  fs.writeFileSync(path.join(dir, '.tmp_update', 'bin', 'storyTeller'), Buffer.alloc(10))
  fs.writeFileSync(path.join(dir, 'autorun.inf'), '[autorun]')
  const n = await sendTelmiOSUpdate({hostname: '127.0.0.1', port, token: '1'}, dir)
  assert.equal(n, 3)
  assert.deepEqual(calls[0].slice(0, 2), ['DELETE', '/api/update'])
  assert.deepEqual(calls.slice(1, 4).map((c) => c[2]).sort(), ['Update/.tmp_update/bin/storyTeller', 'Update/.tmp_update/runtime.sh', 'Update/autorun.inf'])
  const commit = calls[4]
  assert.equal(commit[1], '/api/update/commit')
  assert.deepEqual(JSON.parse(commit[3]).files.find((f) => f.path === '.tmp_update/bin/storyTeller'), {path: '.tmp_update/bin/storyTeller', size: 10})
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-'))
  await assert.rejects(sendTelmiOSUpdate({hostname: '127.0.0.1', port, token: '1'}, empty))
  close(server)
})

test('missingMusic matches tracks on their file name', async () => {
  const {missingMusic} = await import('../public/MainEvents/Helpers/TelmiRemote.js')
  const local = [{id: 'A_B_01_C'}, {id: 'A_B_02_D'}]
  assert.deepEqual(missingMusic(local, ['A_B_01_C.mp3', 'A_B_01_C.png', 'A_B_02_D.png']).map((m) => m.id), ['A_B_02_D'])
})

// Same rules as telmiRemote.c: pairing, signed requests with single-use nonces, body checksums.
test('pairing then signed requests and checked uploads', async () => {
  const {createHmac, createHash, randomBytes} = await import('crypto')
  const {pairStart, pairFinish, uploadFile, getParameters, setParameters} = await import('../public/MainEvents/Helpers/TelmiRemote.js')
  const hmac = (k, m) => createHmac('sha256', k).update(m).digest('hex')
  const sha = (b) => createHash('sha256').update(b).digest('hex')
  const issued = new Set(), keys = {}, files = new Map()
  let pairing = null, written = null
  const nonce = () => { const n = randomBytes(16).toString('hex'); issued.add(n); return n }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x'), chunks = []
    const send = (code, obj) => { res.writeHead(code, {'Content-Type': 'application/json', 'X-Telmi-Nonce': nonce()}); res.end(JSON.stringify(obj)) }
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks), h = req.headers
      if (url.pathname === '/api/info') return send(200, {telmiRemote: 3, nonce: nonce()})
      if (url.pathname === '/api/pair/start') { pairing = {code: '042917', nonce: 'abcd'}; return send(200, {pairNonce: 'abcd'}) }
      if (url.pathname === '/api/pair/finish') {
        const client = url.searchParams.get('client')
        if (h['x-telmi-proof'] !== hmac(pairing.code, 'pair|abcd|' + client)) return send(401, {error: 'bad code'})
        keys[client] = Buffer.from(hmac(pairing.code, 'key|abcd|' + client), 'hex')
        return send(200, {id: 'c0ffee'})
      }
      const key = keys[h['x-telmi-client']], qs = req.url.includes('?') ? req.url.split('?')[1] : ''
      const bodySha = h['x-telmi-sha256'] || sha(Buffer.alloc(0))
      if (!key || !issued.delete(h['x-telmi-nonce']) ||
        h['x-telmi-signature'] !== hmac(key, [req.method, url.pathname, qs, h['x-telmi-nonce'], bodySha].join('\n'))) {
        return send(401, {error: 'bad signature'})
      }
      if (body.length && sha(body) !== bodySha) return send(422, {error: 'checksum mismatch'})
      if (url.pathname === '/api/parameters' && req.method === 'PUT') {
        const p = JSON.parse(body)
        if (p.nightModeEpisodes !== undefined) return send(400, {error: 'unknown parameter'}) // console older than telmiRemote 6
        written = p
        return send(200, {ok: true})
      }
      if (url.pathname === '/api/parameters') return send(200, {audioVolumeMax: 0.5})
      if (url.pathname === '/api/upload' && !/\.(mp3|png|json|txt)$/i.test(url.searchParams.get('path'))) return send(400, {error: 'invalid path'}) // as the console
      if (url.pathname === '/api/upload') { files.set(url.searchParams.get('path'), body); return send(200, {ok: true}) }
      send(404, {error: 'nf'})
    })
  })
  const port = await listen(server), remote = {hostname: '127.0.0.1', port}
  const {pairNonce} = await pairStart(remote)
  await assert.rejects(pairFinish(remote, 'ts-test', '111111', pairNonce), (e) => e.status === 401)
  const {credential, consoleId} = await pairFinish(remote, 'ts-test', '042 917', pairNonce)
  assert.equal(consoleId, 'c0ffee')
  const signed = {...remote, token: credential}
  assert.deepEqual(await getParameters(signed), {audioVolumeMax: 0.5})
  assert.deepEqual(await getParameters(signed), {audioVolumeMax: 0.5}) // chained nonce
  // an older console refuses the night mode limits: sent again without them, the former schedules are never sent
  await setParameters(signed, {audioVolumeMax: 0.4, nightModeEpisodes: 5, nightModeMinutes: 30, quietHoursStart: 600})
  assert.deepEqual(written, {audioVolumeMax: 0.4})
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'up-')), 'a.mp3')
  fs.writeFileSync(file, Buffer.alloc(70000, 7))
  await uploadFile(signed, 'Stories/X/a.mp3', file)
  assert.equal(files.get('Stories/X/a.mp3').length, 70000)
  issued.clear() // console restarted: the stored nonce is unknown, a fresh one is fetched
  assert.deepEqual(await getParameters(signed), {audioVolumeMax: 0.5})
  close(server)
})

const mockConsoleV4 = (token, freeSpace, version = 4, flaky = 0, failPath = null) => {
  const files = new Map(), calls = []
  let failures = flaky
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    const send = (code, obj) => { res.writeHead(code, {'Content-Type': 'application/json'}); res.end(JSON.stringify(obj)) }
    const chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      if (url.pathname === '/api/info') {
        const used = [...files.values()].reduce((a, b) => a + b.length, 0)
        return send(200, {telmiRemote: version, name: 'Salon', freeSpace: freeSpace - used})
      }
      if (req.headers['x-telmi-token'] !== token) return send(401, {error: 'bad access code'})
      calls.push(req.method + ' ' + url.pathname + (url.pathname === '/api/upload' ? ' ' + url.searchParams.get('path') : ''))
      if (url.pathname === '/api/stories') {
        const dirs = [...new Set([...files.keys()].filter((k) => k.startsWith('Stories/') && !k.startsWith('Stories/.')).map((k) => k.split('/')[1]))]
        return send(200, dirs.map((dir) => {
          const md = files.get('Stories/' + dir + '/metadata.json')
          const m = md ? JSON.parse(md.toString()) : {}
          return {dir, uuid: m.uuid, title: m.title, version: m.version || 0}
        }))
      }
      if (url.pathname === '/api/files' && version >= 5) {
        const p = url.searchParams.get('path') + '/'
        return send(200, [...files.keys()].filter((k) => k.startsWith(p)).map((k) => ({path: k.slice(p.length), size: files.get(k).length})))
      }
      if (url.pathname === '/api/upload' && failures > 0 && (failPath === null || url.searchParams.get('path').includes(failPath))) { failures--; return req.socket.destroy() }
      if (url.pathname === '/api/upload' && !/\.(mp3|png|json|txt)$/i.test(url.searchParams.get('path'))) return send(400, {error: 'invalid path'}) // as the console
      if (url.pathname === '/api/upload') { files.set(url.searchParams.get('path'), Buffer.concat(chunks)); return send(200, {ok: true}) }
      if (url.pathname === '/api/item' && req.method === 'DELETE') {
        const p = url.searchParams.get('path'), keys = [...files.keys()].filter((k) => k.startsWith(p + '/'))
        if (!keys.length) return send(404, {error: 'not found'})
        keys.forEach((k) => files.delete(k))
        return send(200, {ok: true})
      }
      if (url.pathname === '/api/move' && req.method === 'PUT') {
        const from = url.searchParams.get('from'), to = url.searchParams.get('to')
        ;[...files.keys()].filter((k) => k.startsWith(to + '/')).forEach((k) => files.delete(k))
        ;[...files.keys()].filter((k) => k.startsWith(from + '/')).forEach((k) => { files.set(to + k.slice(from.length), files.get(k)); files.delete(k) })
        return send(200, {ok: true})
      }
      send(404, {error: 'nf'})
    })
  })
  return {server, files, calls}
}

const makeStory = (size) => {
  const story = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'story-')), 'Conte')
  fs.mkdirSync(path.join(story, 'audios'), {recursive: true})
  fs.writeFileSync(path.join(story, 'nodes.json'), '{}')
  fs.writeFileSync(path.join(story, 'audios', 'a.mp3'), Buffer.alloc(size, 1))
  return story
}

test('telmiRemote 4: sent under a hidden name, then moved in place', async () => {
  const {server, files, calls} = mockConsoleV4('123456', 500e6), port = await listen(server)
  files.set('Stories/Conte/old.mp3', Buffer.from('old'))
  files.set('Stories/.Conte.partial/junk.mp3', Buffer.from('cut'))
  await transferStory({hostname: '127.0.0.1', port, token: '123456'}, makeStory(1000))
  assert.deepEqual([...files.keys()].sort(), ['Stories/Conte/audios/a.mp3', 'Stories/Conte/nodes.json'])
  assert.ok(calls.some((c) => c.startsWith('PUT /api/upload')) && calls[calls.length - 1] === 'PUT /api/move')
  close(server)
})

test('no room on the console: clean error, nothing sent', async () => {
  const {server, files} = mockConsoleV4('123456', 25e6), port = await listen(server)
  await assert.rejects(
    transferStory({hostname: '127.0.0.1', port, token: '123456'}, makeStory(10e6)),
    (e) => e.local === true && /^disk-full-error : console/.test(e.message)
  )
  assert.equal(files.size, 0)
  close(server)
})

test('telmiRemote 5: a cut transfer resumes, received files are not sent again, a blip is retried', async () => {
  // a.mp3 fails 3 times: the first transfer gives up (1 try + 2 retries), the second one resumes
  const {server, files, calls} = mockConsoleV4('123456', 500e6, 5, 3, 'a.mp3'), port = await listen(server)
  const story = makeStory(1000), remote = {hostname: '127.0.0.1', port, token: '123456'}
  await assert.rejects(transferStory(remote, story))
  const sentBefore = calls.filter((c) => c.endsWith('nodes.json')).length
  await transferStory(remote, story)
  assert.ok([...files.keys()].includes('Stories/Conte/audios/a.mp3') && [...files.keys()].includes('Stories/Conte/nodes.json'))
  assert.equal(calls.filter((c) => c.endsWith('nodes.json')).length, sentBefore) // not sent again
  close(server)
})

test('telmiRemote 5: files left by another version are not reused', async () => {
  const {server, files, calls} = mockConsoleV4('123456', 500e6, 5), port = await listen(server)
  files.set('Stories/.Conte.partial/nodes.json', Buffer.from('{}')) // same name and size, but no marker of this version
  await transferStory({hostname: '127.0.0.1', port, token: '123456'}, makeStory(1000))
  assert.equal(calls.filter((c) => c.endsWith('nodes.json')).length, 1)
  close(server)
})

test('an older version on the console only receives the files of patch.json, its folder renamed', async () => {
  const {server, files, calls} = mockConsoleV4('123456', 500e6, 5), port = await listen(server)
  const story = makeStory(1000)
  fs.writeFileSync(path.join(story, 'metadata.json'), JSON.stringify({uuid: 'u-1', title: 'Conte', version: 3}))
  fs.mkdirSync(path.join(story, 'images'), {recursive: true})
  fs.writeFileSync(path.join(story, 'images', 's0.0.png'), 'new picture')
  fs.writeFileSync(path.join(story, 'patch.json'), JSON.stringify({fromVersion: 2, files: ['images/s0.0.png', 'metadata.json']}))
  files.set('Stories/Old name/metadata.json', Buffer.from(JSON.stringify({uuid: 'u-1', version: 2})))
  files.set('Stories/Old name/audios/a.mp3', Buffer.alloc(1000, 1))
  files.set('Stories/Old name/images/s0.0.png', Buffer.from('old picture'))
  await transferStory({hostname: '127.0.0.1', port, token: '123456'}, story)
  const uploads = calls.filter((c) => c.startsWith('PUT /api/upload'))
  assert.deepEqual(uploads.map((c) => c.split(' ').pop()), ['Stories/Conte/images/s0.0.png', 'Stories/Conte/metadata.json'])
  assert.equal(files.get('Stories/Conte/images/s0.0.png').toString(), 'new picture')
  assert.ok(files.has('Stories/Conte/audios/a.mp3')) // kept, not sent again
  assert.ok(![...files.keys()].some((k) => k.startsWith('Stories/Old name/')))
  close(server)
})
