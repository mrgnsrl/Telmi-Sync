import {dialog, ipcMain, shell} from 'electron'
import * as fs from 'fs'
import * as path from 'path'
import runProcess from './Processes/RunProcess.js'
import {getLibraryLocation, getTmpPath, setLibraryLocation, setTmpLocation} from './Helpers/AppPaths.js'
import {LOGS_DIR, clearLogs, logger, readLogs} from './Helpers/Logs.js'
import {tasksSnapshot} from './Helpers/TasksRegistry.js'

const log = logger('library')

// Where the library is (stories, music, temporary files): chosen in the Telmi Sync settings.
function mainEventLibrary(mainWindow) {
  // Free space of the disks Telmi Sync writes on (Téléchargements tab): the library, and the temporary folder
  // when it is on another disk. null for a disk not plugged in.
  const space = (dir) => {
    try {
      const st = fs.statfsSync(dir)
      return {path: dir, free: st.bavail * st.bsize, total: st.blocks * st.bsize, device: fs.statSync(dir).dev}
    } catch (e) {
      return null
    }
  }
  ipcMain.on('storage-get', () => {
    const location = getLibraryLocation(), library = location.missing ? null : space(location.current)
    let tmp = null
    try {
      tmp = space(getTmpPath())
    } catch (e) {
      tmp = null
    }
    mainWindow.webContents.send('storage-data', {
      library,
      libraryPath: location.missing ? location.configured : location.current,
      tmp: tmp !== null && library !== null && tmp.device !== library.device ? tmp : null
    })
  })

  const refresh = () => {
    mainWindow.webContents.send('library-location-data', getLibraryLocation())
    ipcMain.emit('local-stories-get')
    ipcMain.emit('local-musics-get')
  }

  ipcMain.on('library-location-get', () => mainWindow.webContents.send('library-location-data', getLibraryLocation()))

  ipcMain.on('library-location-choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {properties: ['openDirectory', 'createDirectory']})
    mainWindow.webContents.send('library-location-chosen', result.canceled || !result.filePaths.length ? null : result.filePaths[0])
  })

  // Folder of the temporary files (downloads, builds), e.g. on a disk with more room. null: back in the library.
  ipcMain.on('library-tmp-choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {properties: ['openDirectory', 'createDirectory']})
    if (!result.canceled && result.filePaths.length) {
      setTmpLocation(result.filePaths[0])
      log.info('Temporary folder moved to ' + result.filePaths[0])
      mainWindow.webContents.send('library-location-data', getLibraryLocation())
    }
  })
  ipcMain.on('library-tmp-reset', () => {
    const old = getLibraryLocation().tmpCurrent
    setTmpLocation(null)
    fs.rmSync(path.join(old, 'store-builder'), {recursive: true, force: true})
    log.info('Temporary folder back in the library')
    mainWindow.webContents.send('library-location-data', getLibraryLocation())
  })

  // Journal of Telmi Sync, shown in the settings
  ipcMain.on('logs-get', () => mainWindow.webContents.send('logs-data', readLogs()))
  ipcMain.on('logs-clear', () => {
    clearLogs()
    mainWindow.webContents.send('logs-data', [])
  })
  ipcMain.on('logs-open-folder', () => shell.openPath(LOGS_DIR))

  // root: new folder (null = default place); move: bring the current stories and music along
  ipcMain.on('library-move', (event, root, move) => {
    const from = getLibraryLocation().current, to = root === null ? getLibraryLocation().default : root
    // a download or a build writes in the library and its temporary folder: moving it now would break both
    const busy = tasksSnapshot().running
    if (move && busy.length) {
      log.warn('Library not moved: ' + busy.length + ' task(s) running')
      mainWindow.webContents.send('library-move-error', path.basename(to), 'library-busy')
      return mainWindow.webContents.send('library-move-task', '', '', 0, 0)
    }
    log.info('Library location: ' + from + ' -> ' + to + (move ? ' (moving the content)' : ''))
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
