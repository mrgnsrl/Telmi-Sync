import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import {compareDownloads, readFrames, removeAds} from '../public/MainEvents/Processes/Store/Helpers/AdRemoval.js'

// Fake MP3 pieces: MPEG 1 layer III frames, 128 kb/s, 44.1 kHz (417 bytes, 26 ms each), random contents.
const piece = (seconds, seed) => {
  const count = Math.round(seconds / (1152 / 44100)), frames = []
  for (let k = 0; k < count; k++) {
    const f = crypto.createHash('sha512').update(seed + ':' + k).digest()
    const body = Buffer.alloc(417)
    for (let i = 4; i < 417; i++) {
      body[i] = f[i % 64] ^ (i & 0xFF)
    }
    body[0] = 0xFF; body[1] = 0xFB; body[2] = 0x90; body[3] = 0x64
    frames.push(body)
  }
  return Buffer.concat(frames)
}
const id3 = Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, 20]), Buffer.alloc(20)])
const part1 = piece(600, 'episode-1'), part2 = piece(500, 'episode-2')

test('frames are read, tags skipped', () => {
  const frames = readFrames(Buffer.concat([id3, part1]))
  assert.equal(frames.length, Math.round(600 / (1152 / 44100)))
  assert.equal(frames[0].offset, id3.length)
})

test('ads that differ between two downloads are removed, the episode kept whole', () => {
  const first = Buffer.concat([id3, piece(30, 'ad-a'), part1, piece(45, 'ad-b'), part2])
  const second = Buffer.concat([piece(20, 'ad-c'), part1, piece(30, 'ad-a'), part2])
  const result = compareDownloads(first, second)
  assert.deepEqual(result.removed, [30, 45])
  assert.deepEqual(Buffer.concat(result.keep.map((f) => first.subarray(f.offset, f.offset + f.length))), Buffer.concat([part1, part2]))
})

test('nothing removed when both downloads are the same, or not comparable', () => {
  const file = Buffer.concat([piece(30, 'ad-a'), part1])
  assert.equal(compareDownloads(file, file), null)
  assert.equal(compareDownloads(file, piece(630, 'something else')), null)
  assert.equal(compareDownloads(Buffer.from('not an mp3 at all'.repeat(1000)), file), null)
})

test('removeAds rewrites the file and tells what it removed', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ads-')), file = path.join(dir, 'episode')
  fs.writeFileSync(file, Buffer.concat([piece(15, 'ad-a'), part1]))
  const removed = await removeAds(file, async (dst) => fs.writeFileSync(dst, Buffer.concat([piece(15, 'ad-z'), part1])))
  assert.deepEqual(removed, [15])
  assert.deepEqual(fs.readFileSync(file), part1)
  assert.equal(fs.existsSync(file + '.second'), false)
  fs.rmSync(dir, {recursive: true, force: true})
})
