import * as fs from 'fs'
import * as crypto from 'crypto'
import {getStoresPath} from './AppPaths.js'

// Identity of this Telmi Sync for the consoles it is paired with (Saves/.remoteKeys on the console).
const CLIENT_FILE = 'wifi-client.json'

const
  getClientId = () => {
    const file = getStoresPath(CLIENT_FILE)
    try {
      const id = JSON.parse(fs.readFileSync(file).toString('utf8')).id
      if (/^[a-z0-9-]{4,32}$/.test(id)) {
        return id
      }
    } catch (e) {
      // first time
    }
    const id = 'ts-' + crypto.randomBytes(6).toString('hex')
    fs.writeFileSync(file, JSON.stringify({id}))
    return id
  },

  // A new random key, written on the SD card by Telmi Sync itself (no code to type).
  newPairingKey = () => crypto.randomBytes(32).toString('hex')

export {getClientId, newPairingKey}
