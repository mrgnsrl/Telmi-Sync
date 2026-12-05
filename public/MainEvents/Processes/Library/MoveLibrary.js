import fs from 'fs'
import path from 'path'
import {getProcessParams} from '../Helpers/ProcessParams.js'

// Moves the stories and the music of the library to another folder (e.g. an external disk): each story / track is
// copied, then removed from the old place, so an interruption leaves everything readable in one place or the other.
const main = () => {
  const
    [oldRoot, newRoot] = getProcessParams(),
    entries = ['stories', 'music'].flatMap((dir) => {
      const src = path.join(oldRoot, dir)
      return fs.existsSync(src) ? fs.readdirSync(src).map((name) => ({dir, name})) : []
    })

  ;['stories', 'music', 'tmp'].forEach((dir) => fs.mkdirSync(path.join(newRoot, dir), {recursive: true}))
  entries.forEach(({dir, name}, k) => {
    process.stdout.write('*moving-library*' + (k + 1) + '*' + entries.length + '*')
    const src = path.join(oldRoot, dir, name), dst = path.join(newRoot, dir, name)
    if (!fs.existsSync(dst)) {
      fs.cpSync(src, dst, {recursive: true})
    }
    fs.rmSync(src, {recursive: true, force: true})
  })
  fs.rmSync(path.join(oldRoot, 'tmp'), {recursive: true, force: true})
  process.stdout.write('success')
}

try {
  main()
} catch (e) {
  process.stderr.write(e && e.message ? e.message : String(e))
}
