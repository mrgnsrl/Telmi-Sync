import * as fs from 'fs'
import * as path from 'path'
import {getStoresPath} from './AppPaths.js'
import {VOICES_VERSION, VOICE_TEXTS} from './ConsoleVoicesTexts.js'

// Spoken messages of Telmi OS, generated with Piper by Processes/TelmiOS/ConsoleVoices.js into the stores folder.
const
  getVoicesPath = () => getStoresPath('console-voices'),

  // Generated files, or null when not generated yet (or for an older version of the texts).
  readVoices = () => {
    const dir = getVoicesPath()
    try {
      const stamp = JSON.parse(fs.readFileSync(path.join(dir, 'version.json')).toString('utf8'))
      if (stamp.version !== VOICES_VERSION) {
        return null
      }
      const files = Object.keys(VOICE_TEXTS).map((id) => ({id, file: path.join(dir, id + '.mp3')}))
      return files.every((f) => fs.existsSync(f.file)) ? files : null
    } catch (e) {
      return null
    }
  },

  // Copies the voices on the SD card of a console (nothing if not generated).
  copyVoicesToSd = (drive) => {
    const voices = readVoices()
    if (voices === null) {
      return false
    }
    const dst = path.join(drive, 'Saves', '.voice')
    fs.mkdirSync(dst, {recursive: true})
    voices.forEach((v) => fs.copyFileSync(v.file, path.join(dst, v.id + '.mp3')))
    return true
  }

export {VOICES_VERSION, VOICE_TEXTS, getVoicesPath, readVoices, copyVoicesToSd}
