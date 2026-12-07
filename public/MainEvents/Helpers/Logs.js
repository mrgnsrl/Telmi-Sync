import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import * as util from 'util'
import {formatError, whereOf} from './ErrorMessages.js'

// Journal of Telmi Sync (main process): ~/.telmi/logs/telmi-sync.log, readable in the settings.
// One line per event: "2026-12-06 08:40:12 [level] [scope] message". Kept under 2 MB (+ one previous file).
const
  LOGS_DIR = path.join(os.homedir(), '.telmi', 'logs'),
  LOG_FILE = path.join(LOGS_DIR, 'telmi-sync.log'),
  MAX_SIZE = 2 * 1024 * 1024,
  pad = (n) => String(n).padStart(2, '0'),
  stamp = () => {
    const d = new Date()
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
  },
  // an Error is written as one clean line ("key : detail (at File.js:12)"), not as its whole stack
  formatErrorLine = (e) => {
    const where = whereOf(e)
    return formatError(e) + (where ? ' (at ' + where + ')' : '')
  },
  format = (args) => args.map((a) => typeof a === 'string' ? a : (a instanceof Error ? formatErrorLine(a) : util.inspect(a, {depth: 3, breakLength: Infinity}))).join(' ')

let written = 0

const
  writeLog = (level, scope, ...args) => {
    try {
      fs.mkdirSync(LOGS_DIR, {recursive: true})
      if (written === 0 && fs.existsSync(LOG_FILE)) {
        written = fs.statSync(LOG_FILE).size
      }
      if (written > MAX_SIZE) {
        fs.renameSync(LOG_FILE, LOG_FILE + '.1')
        written = 0
      }
      const line = stamp() + ' [' + level + '] [' + scope + '] ' + format(args).replace(/\s*\n\s*/g, ' ⏎ ').slice(0, 4000) + '\n'
      fs.appendFileSync(LOG_FILE, line)
      written += Buffer.byteLength(line)
    } catch (e) {
      // the journal must never break the app
    }
  },

  logger = (scope) => ({
    info: (...a) => writeLog('info', scope, ...a),
    warn: (...a) => writeLog('warn', scope, ...a),
    error: (...a) => writeLog('error', scope, ...a)
  }),

  // last lines of the journal (current file, then the previous one if needed)
  readLogs = (maxLines = 1500) => {
    const lines = []
    for (const f of [LOG_FILE, LOG_FILE + '.1']) {
      if (lines.length >= maxLines) {
        break
      }
      try {
        const content = fs.readFileSync(f).toString('utf8').split('\n').filter((l) => l !== '')
        lines.unshift(...content.slice(-(maxLines - lines.length)))
      } catch (e) {
        // no file yet
      }
    }
    return lines
  },

  clearLogs = () => {
    fs.rmSync(LOG_FILE, {force: true})
    fs.rmSync(LOG_FILE + '.1', {force: true})
    written = 0
  }

export {LOGS_DIR, LOG_FILE, logger, writeLog, readLogs, clearLogs}
