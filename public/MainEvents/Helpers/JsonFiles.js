import * as fs from 'fs'
import * as path from 'path'

// Settings and lists kept as JSON files (stores, followed podcasts, season packs, consoles, queue...).
//  - written atomically (temporary file then rename): a crash or a power cut while writing never leaves half a file;
//  - a file that cannot be read any more is kept aside (<name>.corrupt-<date>) instead of being overwritten, and
//    the default value is used: losing season-packs.json used to rebuild every pack with new ids (duplicates).
const
  writeJson = (file, data) => {
    const tmp = file + '.' + process.pid + '.tmp'
    fs.mkdirSync(path.dirname(file), {recursive: true})
    fs.writeFileSync(tmp, JSON.stringify(data))
    try {
      fs.renameSync(tmp, file)
    } catch (e) {
      // Windows: the destination may be open elsewhere for a moment
      fs.copyFileSync(tmp, file)
      fs.rmSync(tmp, {force: true})
    }
  },

  readJson = (file, fallback, onCorrupt = () => {}) => {
    let raw
    try {
      raw = fs.readFileSync(file)
    } catch (e) {
      return fallback // not there yet
    }
    try {
      return JSON.parse(raw.toString('utf8'))
    } catch (e) {
      const aside = file + '.corrupt-' + new Date().toISOString().replace(/[:.]/g, '-')
      try {
        fs.renameSync(file, aside)
      } catch (ignored) {
        // read-only: left as it is
      }
      onCorrupt(aside, e)
      return fallback
    }
  }

export {readJson, writeJson}
