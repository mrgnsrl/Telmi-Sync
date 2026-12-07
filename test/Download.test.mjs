// downloadFile against a local server: cut connections resume, redirects, servers ignoring Range.
// Needs the npm packages (xml2js is imported by Request.js): run after yarn install.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as http from 'node:http'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {downloadFile} from '../public/MainEvents/Helpers/Request.js'

const
  DATA = Buffer.alloc(300000).map((_, i) => (i * 7) % 251),
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dl-test-')),
  counters = {}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x'), mode = url.pathname.slice(1)
  counters[mode] = (counters[mode] || 0) + 1
  const range = /bytes=(\d+)-/.exec(req.headers.range || ''), start = range ? parseInt(range[1], 10) : 0
  if (mode === 'redirect') {
    res.writeHead(302, {location: '/cut'})
    return res.end()
  }
  if (mode === 'missing') {
    res.writeHead(404)
    return res.end()
  }
  if (mode === 'norange' || start === 0 || mode === 'ignore') {
    if (mode === 'ignore' && counters[mode] === 1) {
      // whole file announced, cut at 100 KB, and the Range of the next request ignored
      res.writeHead(200, {'content-length': DATA.length, 'accept-ranges': 'bytes'})
      res.write(DATA.subarray(0, 100000))
      return setTimeout(() => res.destroy(), 50)
    }
    res.writeHead(200, {'content-length': DATA.length, 'accept-ranges': mode === 'norange' ? 'none' : 'bytes'})
    if (mode === 'cut' && counters[mode] === 1) {
      res.write(DATA.subarray(0, 120000))
      return setTimeout(() => res.destroy(), 50)
    }
    return res.end(DATA)
  }
  const part = DATA.subarray(start)
  res.writeHead(206, {'content-length': part.length, 'content-range': 'bytes ' + start + '-' + (DATA.length - 1) + '/' + DATA.length, 'accept-ranges': 'bytes'})
  res.end(part)
})

const base = await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port)))

test('a complete file', async () => {
  const dst = path.join(tmp, 'a')
  await downloadFile(base + '/ok', dst, () => {})
  assert.deepEqual(fs.readFileSync(dst), DATA)
})

test('a cut connection resumes where it stopped', async () => {
  const dst = path.join(tmp, 'b')
  await downloadFile(base + '/cut', dst, () => {})
  assert.deepEqual(fs.readFileSync(dst), DATA)
  assert.equal(counters.cut, 2)
})

test('a redirect followed by a cut', async () => {
  counters.cut = 0
  const dst = path.join(tmp, 'c')
  await downloadFile(base + '/redirect', dst, () => {})
  assert.deepEqual(fs.readFileSync(dst), DATA)
})

test('a server ignoring Range sends the file again from the start', async () => {
  const dst = path.join(tmp, 'd')
  await downloadFile(base + '/ignore', dst, () => {})
  assert.deepEqual(fs.readFileSync(dst), DATA)
})

test('an HTTP error is reported', async () => {
  await assert.rejects(downloadFile(base + '/missing', path.join(tmp, 'e'), () => {}), /statusCode=404/)
})

test.after(() => {
  server.close()
  fs.rmSync(tmp, {recursive: true, force: true})
})
