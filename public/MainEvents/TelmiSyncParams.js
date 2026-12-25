import { ipcMain } from 'electron'
import {getTelmiSyncParams, saveTelmiSyncParams} from './Helpers/TelmiSyncParams.js'

function mainEventTelmiSyncParams (mainWindow) {
  ipcMain.on(
    'telmi-sync-params-get',
    async (event) => {
      mainWindow.webContents.send('telmi-sync-params', getTelmiSyncParams())
    }
  )
  ipcMain.on(
    'telmi-sync-params-save',
    async (event, params) => {
      const before = getTelmiSyncParams()
      saveTelmiSyncParams(params)
      mainWindow.webContents.send('telmi-sync-params', params)
      // automatic download of the followed podcasts just turned on: run it now (Stores.js)
      // "remove podcast ads" just turned on: the podcast packs already built are rebuilt without ads (Stores.js)
      if ((params.podcastsAutoDownload === true && before.podcastsAutoDownload !== true) ||
        (params.podcastsRemoveAds === true && before.podcastsRemoveAds !== true)) {
        ipcMain.emit('season-packs-auto-run')
      }
    }
  )
}

export default mainEventTelmiSyncParams
