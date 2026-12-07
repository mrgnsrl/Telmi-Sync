import {fail} from '../Helpers/ProcessGuard.js'
import * as fs from 'fs'
import * as path from 'path'

import { getProcessParams } from '../Helpers/ProcessParams.js'
import { isDirectory, rmDirectory } from '../../Helpers/Files.js'

const
  sizeOf = (p) => {
    const st = fs.lstatSync(p)
    return st.isDirectory() ? fs.readdirSync(p).reduce((acc, n) => acc + sizeOf(path.join(p, n)), 0) : st.size
  },
  freeOn = (dir) => {
    try {
      const st = fs.statfsSync(dir)
      return st.bavail * st.bsize
    } catch (e) {
      return Infinity
    }
  },
  // "._file": attributes of macOS written next to each copied file on FAT cards (the console took them for files)
  removeAppleDouble = (dir) => {
    if (process.platform !== 'darwin') {
      return
    }
    fs.readdirSync(dir, {recursive: true})
      .filter((f) => path.basename(f).startsWith('._'))
      .forEach((f) => fs.rmSync(path.join(dir, f), {force: true}))
  },
  MARGIN = 20 * 1024 * 1024

// Copy of a story to the SD card. Written under a hidden name (".name.partial", ignored by Telmi OS and Telmi Sync),
// then renamed: a card pulled out or full in the middle never leaves a broken story, nor removes the previous
// version first. When the card has no room for both versions, the previous one is removed before copying.
function main (dstStoriesPath, srcStoryPath) {
  process.stdout.write('*initialize*0*1*')

  if (!fs.existsSync(srcStoryPath)) {
    return fail('story-not-found', srcStoryPath)
  }

  const
    name = path.basename(srcStoryPath),
    dstStoryPath = path.join(dstStoriesPath, name),
    partialPath = path.join(dstStoriesPath, '.' + name + '.partial'),
    needed = sizeOf(srcStoryPath),
    previous = fs.existsSync(dstStoryPath) ? sizeOf(dstStoryPath) : 0

  rmDirectory(partialPath)
  const free = freeOn(dstStoriesPath)
  if (free < needed + MARGIN) {
    if (free + previous < needed + MARGIN) {
      return fail('disk-full-error', 'SD card: ' + Math.ceil(needed / 1e6) + ' MB needed, ' + Math.floor((free + previous) / 1e6) + ' MB free')
    }
    rmDirectory(dstStoryPath) // not enough room for both versions
  }

  const files = fs.readdirSync(srcStoryPath, {encoding: 'utf8', recursive: true})
  fs.mkdirSync(partialPath, {recursive: true})

  let i = 0
  for (const file of files) {
    process.stdout.write('*transferring-files*' + (i++) + '*' + files.length + '*')

    const
      srcFile = path.join(srcStoryPath, file),
      dstFile = path.join(partialPath, file)

    if (isDirectory(srcFile)) {
      fs.mkdirSync(dstFile, {recursive: true})
      continue
    }
    fs.mkdirSync(path.dirname(dstFile), {recursive: true})
    fs.copyFileSync(srcFile, dstFile)
  }
  removeAppleDouble(partialPath)
  rmDirectory(dstStoryPath)
  fs.renameSync(partialPath, dstStoryPath)
  process.stdout.write('success')
}

const _params_ = getProcessParams()

if (_params_.length === 0) {
  fail('no-file')
} else {
  try {
    main(_params_[0], _params_[1])
  } catch (e) {
    fail(e)
  }
}
