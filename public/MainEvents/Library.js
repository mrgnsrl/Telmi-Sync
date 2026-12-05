import {dialog, ipcMain} from 'electron'
import * as path from 'path'
import runProcess from './Processes/RunProcess.js'
import {getLibraryLocation, setLibraryLocation} from './Helpers/AppPaths.js'

// Where the library is (stories, music, temporary files): chosen in the Telmi Sync settings.
function mainEventLibrary(mainWindow) {
  const refresh = () => {
    mainWindow.webContents.send('library-location-data', getLibraryLocation())
    ipcMain.emit('local-stories-get')
    ipcMain.emit('local-music-get')
  }

  ipcMain.on('library-location-get', () => mainWindow.webContents.send('library-location-data', getLibraryLocation()))

  ipcMain.on('library-location-choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {properties: ['openDirectory', 'createDirectory']})
    mainWindow.webContents.send('library-location-chosen', result.canceled || !result.filePaths.length ? null : result.filePaths[0])
  })

  // root: new folder (null = default place); move: bring the current stories and music along
  ipcMain.on('library-move', (event, root, move) => {
    const from = getLibraryLocation().current, to = root === null ? getLibraryLocation().default : root
    if (!move || path.resolve(from) === path.resolve(to)) {
      setLibraryLocation(root)
      mainWindow.webContents.send('library-move-task', '', '', 0, 0)
      return refresh()
    }
    mainWindow.webContents.send('library-move-task', path.basename(to), 'initialize', 0, 1)
    mainWindow.webContents.send('library-move-waiting', [])
    runProcess(
      mainWindow,
      path.join('Library', 'MoveLibrary.js'),
      [from, to],
      () => setLibraryLocation(root),
      (message, current, total) => mainWindow.webContents.send('library-move-task', path.basename(to), message, current, total),
      (error) => mainWindow.webContents.send('library-move-error', path.basename(to), error),
      () => {
        mainWindow.webContents.send('library-move-task', '', '', 0, 0)
        refresh()
      }
    )
  })
}

export default mainEventLibrary
