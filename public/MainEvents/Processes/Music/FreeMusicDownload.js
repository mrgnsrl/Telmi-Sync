import {fail} from '../Helpers/ProcessGuard.js'
import * as fs from 'fs'
import * as path from 'path'
import {getProcessParams} from '../Helpers/ProcessParams.js'
import {getExtraResourcesPath, getMusicPath, initTmpPath} from '../Helpers/AppPaths.js'
import {downloadFile} from '../../Helpers/Request.js'
import {convertAudio} from '../Import/Helpers/AudioFile.js'
import {convertMusicImage} from '../Import/Helpers/ImageFile.js'
import {musicObjectToName} from '../../Helpers/Music.js'
import {formatError} from '../../Helpers/ErrorMessages.js'
import {logger} from '../../Helpers/Logs.js'

const log = logger('free-music')


// Free tracks -> music library: Artist_Album_NN_Title.mp3 + .png. The cover is written first and the MP3 moved in
// complete (the music list removes an MP3 without its cover).
const main = async (jsonPath) => {
  const
    tracks = JSON.parse(fs.readFileSync(jsonPath).toString('utf8')),
    tmp = initTmpPath('free-music-' + process.pid),
    musicPath = getMusicPath(),
    covers = new Map(), // image url -> converted png (one download per album)
    failures = []

  fs.mkdirSync(musicPath, {recursive: true})
  for (let i = 0; i < tracks.length; i++) {
    const t = tracks[i]
    process.stdout.write('*free-music-downloading*' + i + '*' + tracks.length + '*')
    const
      name = musicObjectToName({artist: t.artist || 'inconnu', album: t.album || 'Musique libre', track: String(t.track || 1).padStart(2, '0'), title: t.title || 'piste'}),
      mp3 = path.join(musicPath, name + '.mp3'),
      png = path.join(musicPath, name + '.png')
    if (fs.existsSync(mp3) && fs.existsSync(png)) {
      continue
    }
    try {
      // cover
      let cover = t.image ? covers.get(t.image) : undefined
      if (cover === undefined && t.image) {
        const src = path.join(tmp, 'cover-' + covers.size), dst = src + '.png'
        try {
          await downloadFile(t.image, src, () => {})
          await convertMusicImage(src, dst)
          cover = fs.existsSync(dst) ? dst : null
        } catch (e) {
          cover = null
        }
        covers.set(t.image, cover)
      }
      fs.copyFileSync(cover || path.join(getExtraResourcesPath(), 'assets', 'images', 'unknow-album.png'), png)
      // audio, converted for the console (any format: OGG / FLAC of Wikimedia, MP3 elsewhere)
      const src = path.join(tmp, 'audio-' + i), converted = path.join(tmp, 'audio-' + i + '.mp3')
      await downloadFile(t.download, src, () => {})
      await convertAudio(src, converted, false, true)
      fs.rmSync(src, {force: true})
      try {
        fs.renameSync(converted, mp3)
      } catch (e) {
        fs.copyFileSync(converted, mp3)
        fs.rmSync(converted, {force: true})
      }
    } catch (e) {
      fs.rmSync(png, {force: true})
      const reason = formatError(e)
      log.warn('track not downloaded: ' + (t.title || '?') + ' — ' + reason)
      failures.push((t.title || '?') + ' (' + reason + ')')
    }
  }
  fs.rmSync(tmp, {recursive: true, force: true})
  if (failures.length) {
    process.stderr.write('free-music-failed : ' + failures.slice(0, 3).join(' | ') + (failures.length > 3 ? ' (+' + (failures.length - 3) + ')' : ''))
    return
  }
  process.stdout.write('success')
}

const params = getProcessParams()
if (!params.length) {
  process.stderr.write('no-file')
} else {
  main(params[0]).catch((e) => fail(e))
}
