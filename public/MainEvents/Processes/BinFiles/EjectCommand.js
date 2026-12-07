import {spawn} from 'child_process'
import {getExtraResourcesPath} from '../Helpers/AppPaths.js'
import * as path from 'path'

const
  getEjectFileName = () => {
    return process.platform === 'win32' ? 'eject.bat' : 'eject.sh'
  },

  getEjectFilePath = () => {
    return path.join(getExtraResourcesPath(), 'eject', process.platform, getEjectFileName())
  },

  pathEject = getEjectFilePath(),

  spawnEject = (drive) => {
    return process.platform === 'win32' ?
      spawn('cmd.exe', ['/c', pathEject, drive]) :
      spawn(pathEject, [drive])
  },

  ejectDrive = (drive) => {
    return new Promise((resolve, reject) => {
      try {
        const stream = spawnEject(drive)
        let output = ''
        stream.stderr.on('data', (d) => {
          output = (output + d.toString()).slice(-300)
        })
        stream.on('error', (e) => reject(e))
        stream.on('close', (code) => {
          if (code === 0) {
            resolve()
          } else {
            // usually a file still open on the SD card
            reject(new Error('eject-failed : ' + (output.trim().split('\n').pop() || 'exit code ' + code)))
          }
        })
      } catch (e) {
        reject(e)
      }
    })
  }

export {ejectDrive}
