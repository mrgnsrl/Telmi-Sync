import {test} from 'node:test'
import assert from 'node:assert/strict'
import {formatError, wifiFailure, whereOf, isOnlyNodeWarning} from '../public/MainEvents/Helpers/ErrorMessages.js'

test('clean messages are kept', () => {
  assert.equal(formatError('wifi-unreachable'), 'wifi-unreachable')
  assert.equal(formatError('audio-conversion-failed : a.mp3 : bad'), 'audio-conversion-failed : a.mp3 : bad')
  assert.equal(formatError(new Error('tts-failed : no voice')), 'tts-failed : no voice')
})

test('empty errors', () => {
  assert.equal(formatError(undefined), 'unexpected-error')
  assert.equal(formatError(null), 'unexpected-error')
  assert.equal(formatError(''), 'unexpected-error')
})

test('system errors get a key, a readable detail and the file', () => {
  const e = Object.assign(new Error("ENOSPC: no space left on device, write '/Volumes/Disk/x.mp3'"), {code: 'ENOSPC', path: '/Volumes/Disk/x.mp3'})
  assert.equal(formatError(e), 'disk-full-error : no space left on the disk — /Volumes/Disk/x.mp3')
  assert.equal(formatError("Error: EACCES: permission denied, open '/a/b.json'"), 'permission-denied : permission denied — /a/b.json')
  assert.match(formatError(Object.assign(new Error('read ECONNRESET'), {code: 'ECONNRESET'})), /^network-error : connection reset/)
  assert.match(formatError('Error: getaddrinfo ENOTFOUND feeds.example.com'), /^network-offline : /)
})

test('http and download errors', () => {
  assert.equal(formatError(new Error('statusCode=404 : https://cdn.example.com/a.mp3')), 'http-error : HTTP 404 (not found) — cdn.example.com/a.mp3')
  assert.equal(formatError(new Error('Unable to connect to : https://x.org/f.mp3')), 'network-timeout : no answer — x.org/f.mp3')
  assert.match(formatError(new Error('Connection reset : https://x.org/f.mp3')), /^network-error : connection lost/)
})

test('stack traces and node warnings are not the message', () => {
  const text = "(node:123) Warning: something\nTypeError: Cannot read properties of undefined (reading 'title')\n    at main (file:///a/StoreBuild.js:12:3)\n    at node:internal/x"
  assert.equal(formatError(text), "unexpected-error : Cannot read properties of undefined (reading 'title')")
  assert.equal(isOnlyNodeWarning('(node:12) DeprecationWarning: x\n(Use `node --trace-deprecation ...` to show where)'), true)
  assert.equal(isOnlyNodeWarning('(node:12) Warning: x\nError: boom'), false)
})

test('where an error happened', () => {
  const e = new Error('x')
  e.stack = 'Error: x\n    at foo (node:internal/a:1:1)\n    at main (file:///Users/me/app/public/MainEvents/Processes/Store/StoreBuild.js:42:7)'
  assert.equal(whereOf(e), 'StoreBuild.js:42')
})

test('long details are shortened', () => {
  assert.ok(formatError('x'.repeat(1000) + ' boom').length < 280)
})

test('console errors', () => {
  assert.equal(wifiFailure({status: 401}), 'wifi-bad-code')
  assert.equal(wifiFailure(Object.assign(new Error('disk full'), {status: 507})), 'wifi-console-error : HTTP 507 — disk full')
  assert.equal(wifiFailure(Object.assign(new Error('connect ETIMEDOUT 192.168.1.20:8080'), {code: 'ETIMEDOUT'})), 'wifi-unreachable : no answer (timeout) — 192.168.1.20:8080')
})

test('network errors name the server', () => {
  assert.equal(formatError(Object.assign(new Error('getaddrinfo ENOTFOUND feeds.example.com'), {code: 'ENOTFOUND', hostname: 'feeds.example.com'})), 'network-offline : server not found (no internet?) — feeds.example.com')
  assert.equal(formatError('Error: connect ECONNREFUSED 192.168.1.20:8080'), 'network-error : connection refused — 192.168.1.20:8080')
  assert.equal(formatError('Error: read ECONNRESET'), 'network-error : connection reset by the server')
})
