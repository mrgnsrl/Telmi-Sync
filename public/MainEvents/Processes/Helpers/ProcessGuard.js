// Imported first by every background process (Processes/**): no error may leave a process without a clean message.
//  - a crash (exception nobody caught, promise rejection nobody caught) is written in the journal with where it
//    happened, then reported to RunProcess as one clean line ("key : detail", see Helpers/ErrorMessages.js);
//  - Node warnings go to the journal instead of stderr (anything on stderr stops the task);
//  - fail(e) reports an expected failure the same clean way.
import {formatError, whereOf} from '../../Helpers/ErrorMessages.js'
import {logger} from '../../Helpers/Logs.js'

const
  scriptName = () => {
    const script = process.argv.find((a) => /Processes[/\\].+\.js$/.test(a)) || process.argv.find((a) => a.endsWith('.js')) || 'process'
    const m = script.replace(/\\/g, '/').match(/Processes\/(.+)$/)
    return m ? m[1] : script
  },
  name = scriptName(),
  log = logger('process'),

  report = (message) => {
    try {
      process.stderr.write(message)
    } catch (e) {
      // stderr closed: the task is already over
    }
  }

let reported = false, tolerant = false

const
  fail = (e, context) => {
    const message = formatError(e)
    if (!reported) {
      reported = true
      report(context ? message + (message.includes(' : ') ? ' — ' : ' : ') + context : message)
    }
    return message
  },

  crash = (kind, e) => {
    const message = formatError(e), where = whereOf(e)
    log.error(name + ' ' + kind + ': ' + message + (where ? ' (at ' + where + ')' : ''))
    if (!reported) {
      reported = true
      report(message)
    }
  },

  // some processes carry on after a stray rejection (a picture that could not be converted): journal only
  tolerateRejections = () => {
    tolerant = true
  }

process.on('uncaughtException', (e) => crash('crashed', e))
process.on('unhandledRejection', (e) => {
  if (tolerant) {
    const where = whereOf(e)
    log.warn(name + ' ignored error: ' + formatError(e) + (where ? ' (at ' + where + ')' : ''))
    return
  }
  crash('stopped on an error nobody handled', e)
})
process.removeAllListeners('warning')
process.on('warning', (w) => log.warn(name + ' warning: ' + (w && w.message ? w.message : String(w))))

export {fail, tolerateRejections, name as processName}
