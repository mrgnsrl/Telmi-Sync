import {fail} from '../Helpers/ProcessGuard.js'
import * as fs from 'fs'
import * as path from 'path'

import { getProcessParams } from '../Helpers/ProcessParams.js'
import { getMusicPath } from '../Helpers/AppPaths.js'

function main (dstMusicsPath, musicsIds) {
  let i = 0
  for (const musicId of musicsIds) {
    process.stdout.write('*' + musicId + '*' + (++i) + '*' + musicsIds.length + '*')

    const
      srcMusicPath = getMusicPath(musicId),
      srcMusicPathMp3 = srcMusicPath + '.mp3',
      srcMusicPathImg = srcMusicPath + '.png',
      dstMusicPath = path.join(dstMusicsPath, musicId),
      dstMusicPathMp3 = dstMusicPath + '.mp3',
      dstMusicPathImg = dstMusicPath + '.png'

    if (!fs.existsSync(srcMusicPathMp3) || !fs.existsSync(srcMusicPathImg)) {
      continue
    }

    if (fs.existsSync(dstMusicPathMp3) && fs.existsSync(dstMusicPathImg)) {
      continue
    }

    if (fs.existsSync(dstMusicPathMp3)) {
      fs.rmSync(dstMusicPathMp3)
    }

    if (fs.existsSync(dstMusicPathImg)) {
      fs.rmSync(dstMusicPathImg)
    }

    // the cover first, then the track under a temporary name: the console (and Telmi Sync) never see a half-copied track
    fs.copyFileSync(srcMusicPathImg, dstMusicPathImg)
    fs.copyFileSync(srcMusicPathMp3, dstMusicPathMp3 + '.part')
    fs.renameSync(dstMusicPathMp3 + '.part', dstMusicPathMp3)
    if (process.platform === 'darwin') {
      // "._name": attributes of macOS written on FAT cards
      ;[dstMusicPathMp3, dstMusicPathImg].forEach((f) => fs.rmSync(path.join(path.dirname(f), '._' + path.basename(f)), {force: true}))
    }
  }
  process.stdout.write('success')
}

const _params_ = getProcessParams()

if (_params_.length === 0) {
  process.stderr.write('no-file')
} else {
  try {
    main(_params_.shift(), _params_)
  } catch (e) {
    fail(e)
  }
}

