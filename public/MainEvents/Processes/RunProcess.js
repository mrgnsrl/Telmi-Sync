import {utilityProcess} from 'electron'
import * as url from 'url'
import * as path from 'path'
import * as fs from 'fs'
import {getElectronAppPath, getTmpPath} from '../Helpers/AppPaths.js'
import {rmDirectory} from '../Helpers/Files.js'
import {logger} from '../Helpers/Logs.js'
import {formatError, isOnlyNodeWarning} from '../Helpers/ErrorMessages.js'

const log = logger('process')

const __dirname = url.fileURLToPath(new URL('.', import.meta.url))

function runProcess(mainWindow, jsFile, arrayParams, onSuccess, onProgress, onError, onFinished) {
  const
    taskProcess = utilityProcess.fork(
      path.join(__dirname, jsFile),
      ['[electron-apppath]' + getElectronAppPath(), ...arrayParams.map(v => '[electron]' + v)],
      {stdio: 'pipe'}
    )

  const name = jsFile.replace(/\\/g, '/'), started = Date.now(), elapsed = () => Math.round((Date.now() - started) / 1000) + ' s'
  // how the task ended: a process killed by its caller (cancel) is not a crash
  let succeeded = false, failed = false, killedByCaller = false
  const kill = taskProcess.kill.bind(taskProcess)
  taskProcess.kill = (...args) => {
    if (!succeeded && !failed) {
      killedByCaller = true
    }
    return kill(...args)
  }
  const reportFailure = (message) => {
    if (succeeded || failed) {
      return
    }
    failed = true
    log.error(name + ' failed after ' + elapsed() + ': ' + message)
    kill()
    onError(message)
  }
  log.info(name + ' started', arrayParams.map((p) => String(p).length > 120 ? String(p).slice(0, 120) + '…' : String(p)).join(' | '))

  taskProcess.stdout.on('data', (data) => {
    const progress = data.toString().split('*')
    console.log(progress)

    progress.forEach((p, k) =>
      p === 'error-warning' && mainWindow.webContents.send(p, {title: progress[k + 1], message: progress[k + 2]})
    )

    if (progress[progress.length - 1] === 'success') {
      if (succeeded || failed) {
        return
      }
      succeeded = true
      kill()
      onSuccess()
    } else {
      if (progress.length < 5) {
        reportFailure(formatError(data.toString().trim() || 'unexpected-output'))
      } else {
        if (progress[progress.length - 4] !== 'error-warning') {
          onProgress(progress[progress.length - 4], progress[progress.length - 3], progress[progress.length - 2])
        }
      }
    }
  })

  // anything on stderr ends the task, written in the journal as one clean line ("key : detail")
  taskProcess.stderr.on('data', (data) => {
    const text = data.toString()
    console.log('RunProcess Error : ', text)
    if (isOnlyNodeWarning(text)) {
      // "(node:123) DeprecationWarning…": not an error, it used to stop the task
      log.warn(name + ' warning: ' + text.replace(/\s+/g, ' ').trim().slice(0, 300))
      return
    }
    if (failed || succeeded) {
      log.warn(name + ' more output after its end: ' + formatError(text))
      return
    }
    reportFailure(formatError(text))
  })

  // fatal error of the process itself (V8 out of memory...)
  taskProcess.on('error', (type, location) => reportFailure('process-crashed : ' + (type || 'fatal error') + (location ? ' at ' + location : '')))

  // Temporary folders named after the process (<name>-<pid>, e.g. store-builder-1234) are removed once it ends,
  // also when it failed or was cancelled: downloaded episodes used to pile up there until the disk was full.
  let pid = taskProcess.pid
  taskProcess.once('spawn', () => {
    pid = taskProcess.pid
  })
  taskProcess.once('exit', (code) => {
    console.log('exit', code)
    if (!succeeded && !failed && !killedByCaller && code !== 0) {
      // crashed without a word (out of memory, killed by the system, native crash)
      reportFailure('process-crashed : exit code ' + code)
    } else if (killedByCaller && !succeeded && !failed) {
      log.info(name + ' cancelled after ' + elapsed())
    } else {
      log.info(name + ' ended (' + (succeeded ? 'success' : (failed ? 'failure' : 'code ' + code)) + ', ' + elapsed() + ')')
    }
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
