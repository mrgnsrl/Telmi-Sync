import {app, BrowserWindow, Menu, dialog, ipcMain} from 'electron'
import isDev from 'electron-is-dev'
import mainEventWindow from './MainEvents/Window.js'
import mainEventImport from './MainEvents/Import.js'
import mainEventDownloadFFmpeg from './MainEvents/DownloadFFmpeg.js'
import mainEventLocalStoriesReader from './MainEvents/LocalStories.js'
import mainEventLocalMusicReader from './MainEvents/LocalMusic.js'
import mainEventStores from './MainEvents/Stores.js'
import mainEventRSSFeed from './MainEvents/RSSFeed.js'
import mainEventTelmiOS from './MainEvents/TelmiOS.js'
import mainEventTelmiOSStoriesReader from './MainEvents/TelmiOSStories.js'
import mainEventTelmiWifi from './MainEvents/TelmiWifi.js'
import mainEventPodcastLibrary from './MainEvents/PodcastLibrary.js'
import mainEventTelmiOSMusicReader from './MainEvents/TelmiOSMusic.js'
import mainEventUpdate from './MainEvents/Update.js'
import mainEventLink from './MainEvents/Link.js'
import mainEventStudio from './MainEvents/Studio.js'
import mainEventTelmiSyncParams from './MainEvents/TelmiSyncParams.js'
import mainEventPiperTTS from './MainEvents/PiperTTS.js'
import mainEventAudio from './MainEvents/Audio.js'
import mainEventFileManager from './MainEvents/FilesManager.js'
import mainEventTableState from './MainEvents/TableState.js'
import mainEventLibrary from './MainEvents/Library.js'
import mainEventFreeMusic from './MainEvents/FreeMusic.js'
import {logger} from './MainEvents/Helpers/Logs.js'
import {trackTask, tasksSnapshot} from './MainEvents/Helpers/TasksRegistry.js'
import {formatError, whereOf} from './MainEvents/Helpers/ErrorMessages.js'

// Network hiccups (box restarting, Wi-Fi lost, server closing the connection) must never show a crash dialog:
// the request that failed is retried later. Any other unexpected error is still shown.
const NETWORK_ERRORS = ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNABORTED', 'ENETDOWN']
const log = logger('app')
const where = (e) => {
  const w = whereOf(e)
  return w ? ' (at ' + w + ')' : ''
}
process.on('uncaughtException', (e) => {
  if (e && NETWORK_ERRORS.includes(e.code)) {
    log.warn('Network error ignored: ' + formatError(e) + where(e))
    return
  }
  log.error('Uncaught exception: ' + formatError(e) + where(e))
  dialog.showErrorBox('Telmi Sync', 'Une erreur inattendue s’est produite / An unexpected error occurred :\n\n' +
    formatError(e) + '\n\nDétails dans le journal (Paramètres) / Details in the log (Settings).')
})
process.on('unhandledRejection', (e) => log.warn('Unhandled rejection: ' + formatError(e) + where(e)))

// Every IPC handler is guarded: an exception (or a rejected async handler) is written in the journal with the
// channel that caused it, instead of an uncaught exception without context.
const ipcOn = ipcMain.on.bind(ipcMain)
ipcMain.on = (channel, listener) => ipcOn(channel, (...args) => {
  try {
    const result = listener(...args)
    if (result && typeof result.catch === 'function') {
      result.catch((e) => log.error('IPC "' + channel + '" failed: ' + formatError(e) + where(e)))
    }
  } catch (e) {
    log.error('IPC "' + channel + '" failed: ' + formatError(e) + where(e))
  }
})

// errors of the interface (renderer), sent by src/index.js
ipcOn('log-renderer-error', (event, message, location) => log.error('Interface: ' + String(message).slice(0, 500) + (location ? ' (at ' + location + ')' : '')))
log.info('Telmi Sync ' + app.getVersion() + ' started (' + process.platform + ' ' + process.arch + ', Electron ' + process.versions.electron + ')')
import mainEventServer from './MainEvents/Server.js'

function createWindow() {
  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    frame: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false
    },
  })

  if (isDev) {
    mainWindow.loadURL('http://localhost:3000')
    mainWindow.webContents.openDevTools()
  } else {
    mainWindow.loadFile('build/index.html')
  }
  Menu.setApplicationMenu(null)

  // every task message going to the window also feeds the "Téléchargements" tab (downloads and transfers)
  const sendToWindow = mainWindow.webContents.send.bind(mainWindow.webContents)
  mainWindow.webContents.send = (channel, ...args) => {
    sendToWindow(channel, ...args)
    if (trackTask(channel, args)) {
      sendToWindow('downloads-data', tasksSnapshot())
    }
  }

  mainEventWindow(mainWindow)
  mainEventLink(mainWindow)
  mainEventFileManager(mainWindow)
  mainEventImport(mainWindow)
  mainEventDownloadFFmpeg(mainWindow)
  mainEventLocalStoriesReader(mainWindow)
  mainEventLocalMusicReader(mainWindow)
  mainEventStores(mainWindow)
  mainEventRSSFeed(mainWindow)
  mainEventTelmiOS(mainWindow)
  mainEventTelmiOSStoriesReader(mainWindow)
  mainEventTelmiWifi(mainWindow)
  mainEventPodcastLibrary(mainWindow)
  mainEventTelmiOSMusicReader(mainWindow)
  mainEventUpdate(mainWindow)
  mainEventStudio(mainWindow)
  mainEventTelmiSyncParams(mainWindow)
  mainEventPiperTTS(mainWindow)
  mainEventAudio(mainWindow)
  mainEventTableState(mainWindow)
  mainEventLibrary(mainWindow)
  mainEventFreeMusic(mainWindow)
  mainEventServer(mainWindow)

  return mainWindow
}

function initApp() {
  const gotTheLock = app.requestSingleInstanceLock()

  if (!gotTheLock) {
    app.quit()
    return
  }

  let mainWindow = null

  const setWindow = () => {
    if (!(mainWindow instanceof BrowserWindow)) {
      mainWindow = createWindow()
    }
  }

  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore()
      }
      mainWindow.focus()
    }
  })
  app.on('ready', setWindow)
  app.on('window-all-closed', () => app.quit())
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && setWindow())
}

initApp()
