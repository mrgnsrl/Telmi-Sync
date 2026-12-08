import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import {findDuplicates} from '../public/MainEvents/Helpers/StoryDuplicates.js'

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dups-'))
const pack = (name, uuid, title, episodes, sources = null, time = 0) => {
  const dir = path.join(root, name), audios = path.join(dir, 'audios')
  fs.mkdirSync(audios, {recursive: true})
  episodes.forEach((size, k) => fs.writeFileSync(path.join(audios, 'ss' + k + '.mp3'), Buffer.alloc(size)))
  fs.writeFileSync(path.join(audios, 's0.mp3'), Buffer.alloc(20000)) // a title read aloud
  if (sources) {
    fs.writeFileSync(path.join(audios, 'sources.json'), JSON.stringify(Object.fromEntries(sources.map((u, k) => ['ss' + k + '.mp3', u]))))
  }
  const t = new Date(Date.now() - 100000 + time)
  fs.readdirSync(audios).forEach((f) => fs.utimesSync(path.join(audios, f), t, t))
  return {path: dir, uuid, title}
}

test('duplicates: same id, same title, shared episodes; unrelated packs left alone', () => {
  const stories = [
    pack('a', 'u1', 'Merci Rémi ! - Saison 1', [400000, 500000, 600000], null, 0),
    pack('b', 'u2', 'Merci Remi - saison 1', [700000], null, 1000), // same title once normalized
    pack('c', 'u3', 'Bestioles - Saison 2', [810000, 820000, 830000, 840000], ['x1', 'x2', 'x3', 'x4'], 0),
    pack('d', 'u4', 'Bestioles (manuel)', [910000, 920000, 930000], ['x2', 'x3', 'x4'], 2000), // 3 shared urls
    pack('e', 'u5', 'Old import', [810000, 820000, 830000], null, 0), // same sizes as c, no sources.json
    pack('f', 'u6', 'Autre chose', [111111, 222222, 333333, 444444], null, 0)
  ]
  const groups = findDuplicates(stories)
  const titles = groups.map((g) => g.stories.map((s) => s.title).sort())
  assert.equal(groups.length, 2)
  assert.ok(titles.some((t) => t.includes('Merci Remi - saison 1') && t.includes('Merci Rémi ! - Saison 1')))
  assert.ok(titles.some((t) => t.length === 3 && t.includes('Old import') && t.includes('Bestioles (manuel)')))
  assert.ok(!titles.flat().includes('Autre chose'))
  // the newest one of each group is kept
  const merci = groups.find((g) => g.stories.some((s) => s.uuid === 'u1'))
  assert.equal(merci.stories.find((s) => s.keep).uuid, 'u2')
})

test.after(() => fs.rmSync(root, {recursive: true, force: true}))
