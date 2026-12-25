import * as fs from 'fs'
import * as path from 'path'

// A season pack about to be created may already be in the library under another id: built by hand before the
// podcast was followed, built from another address of the same feed (http / https, feed moved), or imported.
// Building it again made each pack appear twice. It is recognised by its episodes (sources.json: the address of
// each episode, packs built since December 2026), or by its podcast and season label; the new build then takes
// its id and a higher version, and replaces it (Processes/Store/StoreBuild.js removes the folders of that id).

const
  normalize = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),

  readJsonFile = (file) => {
    try {
      return JSON.parse(fs.readFileSync(file).toString('utf8'))
    } catch (e) {
      return null
    }
  },

  // {uuid, version} of the pack of the library that is this one, or null.
  // downloads: addresses of its episodes; series / seasonLabel: as written in metadata.json; taken: uuids already
  // used by another season pack (never two plan items on the same pack)
  findExistingPack = (root, {downloads = [], series = '', seasonLabel = ''}, taken = new Set()) => {
    let names = []
    try {
      names = fs.readdirSync(root)
    } catch (e) {
      return null
    }
    const wanted = new Set(downloads.filter(Boolean)), s = normalize(series), l = normalize(seasonLabel)
    let best = null
    names.forEach((name) => {
      const dir = path.join(root, name), md = readJsonFile(path.join(dir, 'metadata.json'))
      if (md === null || typeof md.uuid !== 'string' || taken.has(md.uuid)) {
        return
      }
      const sources = readJsonFile(path.join(dir, 'audios', 'sources.json'))
      const urls = sources && typeof sources === 'object' ? new Set(Object.values(sources)) : new Set()
      let shared = 0
      wanted.forEach((u) => {
        if (urls.has(u)) {
          shared++
        }
      })
      const byEpisodes = wanted.size > 0 && shared >= Math.max(1, 0.5 * Math.min(wanted.size, urls.size || wanted.size))
      const bySeason = s !== '' && l !== '' && normalize(md.series) === s && normalize(md.seasonLabel) === l
      if (!byEpisodes && !bySeason) {
        return
      }
      const score = shared * 10 + (bySeason ? 5 : 0)
      if (best === null || score > best.score) {
        best = {uuid: md.uuid, version: Number.isFinite(md.version) ? md.version : 0, score}
      }
    })
    return best === null ? null : {uuid: best.uuid, version: best.version}
  }

export {findExistingPack}
