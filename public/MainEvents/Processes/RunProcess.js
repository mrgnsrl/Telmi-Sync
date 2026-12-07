import {utilityProcess} from 'electron'
import * as url from 'url'
import * as path from 'path'
import * as fs from 'fs'
import {getElectronAppPath, getTmpPath} from '../Helpers/AppPaths.js'
import {rmDirectory} from '../Helpers/Files.js'
import {logger} from '../Helpers/Logs.js'

const log = logger('process')

const __dirname = url.fileURLToPath(new URL('.', import.meta.url))

function runProcess(mainWindow, jsFile, arrayParams, onSuccess, onProgress, onError, onFinished) {
  const
    taskProcess = utilityProcess.fork(
      path.join(__dirname, jsFile),
      ['[electron-apppath]' + getElectronAppPath(), ...arrayParams.map(v => '[electron]' + v)],
      {stdio: 'pipe'}
    )

  const name = jsFile.replace(/\\/g, '/'), started = Date.now()
  log.info(name + ' started', arrayParams.map((p) => String(p).length > 120 ? String(p).slice(0, 120) + '…' : String(p)).join(' | '))

  taskProcess.stdout.on('data', (data) => {
    const progress = data.toString().split('*')
    console.log(progress)

    progress.forEach((p, k) =>
      p === 'error-warning' && mainWindow.webContents.send(p, {title: progress[k + 1], message: progress[k + 2]})
    )

    if (progress[progress.length - 1] === 'success') {
      taskProcess.kill()
      onSuccess()
    } else {
      if (progress.length < 5) {
        taskProcess.kill()
        onError()
      } else {
        if (progress[progress.length - 4] !== 'error-warning') {
          onProgress(progress[progress.length - 4], progress[progress.length - 3], progress[progress.length - 2])
        }
      }
    }
  })

  taskProcess.stderr.on('data', (data) => {
    console.log('RunProcess Error : ', data.toString())
    log.error(name + ' error:', data.toString().trim())
    taskProcess.kill()
    onError(data.toString())
  })

  // Temporary folders named after the process (<name>-<pid>, e.g. store-builder-1234) are removed once it ends,
  // also when it failed or was cancelled: downloaded episodes used to pile up there until the disk was full.
  let pid = taskProcess.pid
  taskProcess.once('spawn', () => {
    pid = taskProcess.pid
  })
  taskProcess.once('exit', (code) => {
    console.log('exit', code)
    log.info(name + ' ended (code ' + code + ', ' + Math.round((Date.now() - started) / 1000) + ' s)')
    if (pid) {
      try {
        fs.readdirSync(getTmpPath())
          .filter((name) => name.endsWith('-' + pid))
          .forEach((name) => rmDirectory(path.join(getTmpPath(), name)))
      } catch (e) {
        // nothing to clean
      }
    }
    onFinished()
  })

  return {
    process: taskProcess,
    params: arrayParams
  }
}

export default runProcess
