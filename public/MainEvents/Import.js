import {ipcMain} from 'electron'
import runProcess from './Processes/RunProcess.js'

import * as path from 'path'

// Imports run in the background, like downloads: followed in the "Téléchargements" tab
// (music in the Music tab, stories and packs in the Stories tab), never in a window that blocks the app.
const
  AUDIO = /\.(mp3|m4a|aac|ogg|oga|opus|flac|wav|wma|aif|aiff)$/i,
  kindOf = (file) => AUDIO.test(file) ? 'music-import' : 'stories-import'

function mainEventImport(mainWindow) {
  const queues = {
    'stories-import': {running: null, files: []},
    'music-import': {running: null, files: []}
  }

  const
    send = (...args) => mainWindow.webContents.send(...args),
    name = (file) => path.basename(file),

    runImport = (kind) => {
      const queue = queues[kind]
      if (!queue.files.length) {
        queue.running = null
        send(kind + '-waiting', [])
        send(kind + '-task', '', '', 0, 0)
        ipcMain.emit(kind === 'music-import' ? 'local-musics-get' : 'local-stories-get')
        return
      }
      const file = queue.files.shift()
      send(kind + '-task', name(file), 'initialize', 0, 1)
      send(kind + '-waiting', queue.files.map(name))
      queue.running = runProcess(
        mainWindow,
        path.join('Import', 'ImportProcess.js'),
        [file],
        () => {},
        (message, current, total) => send(kind + '-task', name(file), message, current, total),
        (error) => send(kind + '-error', name(file), error),
        () => runImport(kind)
      )
    },

    cancel = (kind) => {
      if (queues[kind].running !== null) {
        queues[kind].running.process.kill()
      }
    }

  ipcMain.on(
    'import',
    async (event, filesPath) => {
      for (const file of filesPath) {
        queues[kindOf(file)].files.push(file)
      }
      for (const kind of Object.keys(queues)) {
        if (queues[kind].running === null && queues[kind].files.length) {
          runImport(kind)
        } else if (queues[kind].running !== null) {
          send(kind + '-waiting', queues[kind].files.map(name))
        }
      }
    }
  )

  ipcMain.on('stories-import-cancel', async () => cancel('stories-import'))
  ipcMain.on('music-import-cancel', async () => cancel('music-import'))
  ipcMain.on('import-cancel', async () => Object.keys(queues).forEach(cancel))
}

export default mainEventImport
