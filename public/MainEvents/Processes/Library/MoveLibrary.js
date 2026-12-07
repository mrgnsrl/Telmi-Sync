import {fail} from '../Helpers/ProcessGuard.js'
import fs from 'fs'
import path from 'path'
import {getProcessParams} from '../Helpers/ProcessParams.js'

// Moves the stories and the music of the library to another folder (e.g. an external disk).
// Everything is copied first (each item under a temporary name, renamed once complete), and the old copies are only
// removed once all of them are in the new place: an interruption (disk full, disk unplugged) leaves the whole
// library readable where it was. A half-copied item left by an earlier attempt is copied again.
const
  sizeOf = (p) => {
    const st = fs.lstatSync(p)
    return st.isDirectory() ? fs.readdirSync(p).reduce((acc, n) => acc + sizeOf(path.join(p, n)), 0) : st.size
  },
  copyItem = (src, dst) => {
    const partial = dst + '.moving'
    fs.rmSync(partial, {recursive: true, force: true})
    fs.cpSync(src, partial, {recursive: true})
    fs.rmSync(dst, {recursive: true, force: true})
    fs.renameSync(partial, dst)
  },

  main = () => {
    const
      [oldRoot, newRoot] = getProcessParams(),
      entries = ['stories', 'music'].flatMap((dir) => {
        const src = path.join(oldRoot, dir)
        return fs.existsSync(src) ? fs.readdirSync(src).filter((name) => !name.endsWith('.moving')).map((name) => ({dir, name})) : []
      }),
      steps = entries.length * 2

    ;['stories', 'music', 'tmp'].forEach((dir) => fs.mkdirSync(path.join(newRoot, dir), {recursive: true}))
    // enough room on the new disk? (checked before copying anything)
    const
      needed = entries.reduce((acc, {dir, name}) => acc + (fs.existsSync(path.join(newRoot, dir, name)) ? 0 : sizeOf(path.join(oldRoot, dir, name))), 0),
      st = fs.statfsSync(newRoot),
      free = st.bavail * st.bsize
    if (free < needed + 200 * 1024 * 1024) {
      return fail('disk-full-error', Math.ceil(needed / 1e9 * 10) / 10 + ' GB needed, ' + Math.floor(free / 1e9 * 10) / 10 + ' GB free on ' + newRoot)
    }
    // 1. copy
    entries.forEach(({dir, name}, k) => {
      process.stdout.write('*moving-library*' + (k + 1) + '*' + steps + '*')
      copyItem(path.join(oldRoot, dir, name), path.join(newRoot, dir, name))
    })
    // 2. everything is there: the old copies go
    entries.forEach(({dir, name}, k) => {
      process.stdout.write('*moving-library*' + (entries.length + k + 1) + '*' + steps + '*')
      fs.rmSync(path.join(oldRoot, dir, name), {recursive: true, force: true})
    })
    fs.rmSync(path.join(oldRoot, 'tmp'), {recursive: true, force: true})
    process.stdout.write('success')
  }

try {
  main()
} catch (e) {
  fail(e)
}
