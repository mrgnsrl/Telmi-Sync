import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'fs'
import os from 'os'
import path from 'path'
import {findExistingPack} from '../public/MainEvents/Helpers/ExistingPack.js'

const library = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-'))
  const pack = (name, md, sources) => {
    fs.mkdirSync(path.join(root, name, 'audios'), {recursive: true})
    fs.writeFileSync(path.join(root, name, 'metadata.json'), JSON.stringify(md))
    if (sources) {
      fs.writeFileSync(path.join(root, name, 'audios', 'sources.json'), JSON.stringify(sources))
    }
  }
  pack('a_old', {uuid: 'old-s1', version: 2, title: 'Grimm Académie - Saison 1'}, {'0.mp3': 'https://x/1.mp3', '1.mp3': 'https://x/2.mp3'})
  pack('b_old', {uuid: 'old-s2', version: 1, title: 'Grimm Académie 2', series: 'Grimm Académie', seasonLabel: 'S02'})
  pack('c_other', {uuid: 'other', version: 1, title: 'Autre'}, {'0.mp3': 'https://y/1.mp3'})
  return root
}

test('a pack already in the library is found by its episodes or by its season', () => {
  const root = library()
  assert.deepEqual(findExistingPack(root, {downloads: ['https://x/1.mp3', 'https://x/2.mp3', 'https://x/3.mp3']}), {uuid: 'old-s1', version: 2})
  assert.deepEqual(findExistingPack(root, {downloads: ['https://z/9.mp3'], series: 'Grimm Academie', seasonLabel: 'S02'}), {uuid: 'old-s2', version: 1})
  assert.equal(findExistingPack(root, {downloads: ['https://z/9.mp3'], series: 'Grimm Académie', seasonLabel: 'S03'}), null)
  assert.equal(findExistingPack(root, {downloads: ['https://x/1.mp3']}, new Set(['old-s1'])), null)
  fs.rmSync(root, {recursive: true, force: true})
})
