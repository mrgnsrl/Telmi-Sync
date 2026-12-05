import * as path from 'path'
import * as fs from 'fs'
import {convertAudioToMp3} from '../../BinFiles/FFmpegCommand.js'
import {findFile} from '../../../Helpers/Files.js'
import {runConcurrentPool} from '../../Helpers/ConcurrencyPool.js'

const
  isAudioFile = (fileName) => {
    const ext = path.extname(fileName).toLowerCase()
    return ext === '.mp3' || ext === '.webm' || ext === '.wma' || ext === '.ogg' || ext === '.flac' || ext === '.m4a' || ext === '.mp4a' || ext === '.aac' || ext === '.wav'
  },
  findAudio = (dir, fileName) => findFile(dir, fileName, ['.mp3', '.webm', '.wma', '.ogg', '.flac', '.m4a', '.mp4a', '.aac', '.wav', '.txt']),

  convertAudio = async (fromPath, toPath, forceConverting, forceVolume) => {
    await convertAudioToMp3(fromPath, toPath, forceConverting, forceVolume)
  },

  convertAudios = (srcAudios, dstAudios, index, length, onEnd, forceConverting, forceVolume) => {
    const failures = []
    if (!srcAudios.length) {
      onEnd(index)
      return
    }

    runConcurrentPool(
      (callback) => {
        if (!srcAudios.length) {
          return false
        }
        const
          srcAudio = srcAudios.shift(),
          dstAudio = dstAudios.shift()

        process.stdout.write('*converting-audio*' + (index++) + '*' + length + '*')

        // a failure must be caught here: an unhandled rejection is written on stderr and the whole task
        // was then reported as failed with an unreadable "UnhandledPromiseRejectionWarning: undefined"
        convertAudio(srcAudio, dstAudio, forceConverting, forceVolume)
          .catch((e) => failures.push(path.basename(srcAudio) + ' : ' + (e && e.message ? e.message : 'conversion impossible')))
          .finally(callback)
        return true
      }
    ).finally(() => {
      if (failures.length) {
        process.stderr.write('audio-conversion-failed : ' + failures.slice(0, 3).join(' | ') + (failures.length > 3 ? ' (+' + (failures.length - 3) + ')' : ''))
      }
      onEnd(index)
    })
  },

  checkCoverExists = (artist, album, coverPath) => {
    const
      prefix = artist + '_' + album,
      dirPath = path.dirname(coverPath),
      foundCover = fs.readdirSync(dirPath).find(
        (v) => v.substring(v.length - 4) === '.png' && v.substring(0, prefix.length) === prefix
      )

    if (foundCover === undefined) {
      return false
    }

    fs.copyFileSync(path.join(dirPath, foundCover), coverPath)
    return true
  }

export {isAudioFile, convertAudio, convertAudios, checkCoverExists, findAudio}
