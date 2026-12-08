import { app, ipcMain } from 'electron'
import { requestJson } from './Helpers/Request.js'
import { isNewerVersion } from './Helpers/Version.js'
import { TELMISYNC_DOWNLOAD_PAGE, TELMISYNC_RELEASES_URL } from './Helpers/ForkReleases.js'

function mainEventUpdate (mainWindow) {
  ipcMain.on('app-version-get', () => {
    mainWindow.webContents.send('app-version', app.getVersion())
  })

  ipcMain.on(
    'check-update',
    async () => {
      // run from the sources (yarn start): the version is always 0.x.0, older than every release; git pull updates
      if (!app.isPackaged) {
        return
      }
      const json = await requestJson(TELMISYNC_RELEASES_URL, {})
      if (!json.length || !isNewerVersion(app.getVersion(), json[0].tag_name)) {
        return
      }
      mainWindow.webContents.send('check-update-data', TELMISYNC_DOWNLOAD_PAGE)
    }
  )
}

export default mainEventUpdate
