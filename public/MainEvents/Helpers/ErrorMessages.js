// Clean, one-line error messages, shared by the main process and the background processes.
//
// formatError(anything) returns "key : detail" (or "key" alone): the key is a translation key of src/Locales
// (the interface shows the translated key followed by the detail), the detail says what failed, in a few words.
// Already clean messages ("wifi-unreachable", "audio-conversion-failed : …") are kept as they are.

const
  // Node / system error codes: [translation key, readable detail]
  SYSTEM_ERRORS = {
    ENOSPC: ['disk-full-error', 'no space left on the disk'],
    EDQUOT: ['disk-full-error', 'disk quota exceeded'],
    EFBIG: ['disk-full-error', 'file too large for this disk (FAT32: 4 GB max)'],
    EACCES: ['permission-denied', 'permission denied'],
    EPERM: ['permission-denied', 'operation not permitted'],
    EROFS: ['disk-read-only', 'read-only disk (SD card locked?)'],
    ENOENT: ['file-not-found', 'file or folder not found'],
    ENOTDIR: ['file-not-found', 'not a folder'],
    EISDIR: ['file-not-found', 'is a folder, not a file'],
    ENOTEMPTY: ['file-busy', 'folder not empty'],
    EEXIST: ['file-busy', 'already exists'],
    EBUSY: ['file-busy', 'file in use by another program'],
    ETXTBSY: ['file-busy', 'file in use by another program'],
    EIO: ['disk-io-error', 'read / write error (disk or SD card unplugged?)'],
    ENXIO: ['disk-io-error', 'device not available (disk or SD card unplugged?)'],
    ENODEV: ['disk-io-error', 'device not available (disk or SD card unplugged?)'],
    EMFILE: ['too-many-files', 'too many open files'],
    ENFILE: ['too-many-files', 'too many open files'],
    ENOMEM: ['out-of-memory', 'not enough memory'],
    ENAMETOOLONG: ['file-name-too-long', 'file name too long'],
    EXDEV: ['file-busy', 'cannot move between two disks'],
    ECONNRESET: ['network-error', 'connection reset by the server'],
    ECONNREFUSED: ['network-error', 'connection refused'],
    ECONNABORTED: ['network-error', 'connection aborted'],
    EPIPE: ['network-error', 'connection closed by the other side'],
    ETIMEDOUT: ['network-timeout', 'no answer (timeout)'],
    ESOCKETTIMEDOUT: ['network-timeout', 'no answer (timeout)'],
    ENOTFOUND: ['network-offline', 'server not found (no internet?)'],
    EAI_AGAIN: ['network-offline', 'server not found (no internet?)'],
    ENETUNREACH: ['network-offline', 'network unreachable'],
    ENETDOWN: ['network-offline', 'network down'],
    EHOSTUNREACH: ['network-offline', 'host unreachable'],
    EHOSTDOWN: ['network-offline', 'host down'],
    CERT_HAS_EXPIRED: ['network-error', 'expired certificate'],
    UNABLE_TO_VERIFY_LEAF_SIGNATURE: ['network-error', 'certificate error'],
    DEPTH_ZERO_SELF_SIGNED_CERT: ['network-error', 'certificate error'],
    ERR_TLS_CERT_ALTNAME_INVALID: ['network-error', 'certificate error'],
    ERR_INVALID_URL: ['network-error', 'invalid address']
  },

  HTTP_STATUS = {
    400: 'bad request', 401: 'authentication required', 403: 'access forbidden', 404: 'not found', 408: 'timeout',
    410: 'gone', 429: 'too many requests, try again later', 500: 'server error', 502: 'server unavailable',
    503: 'server unavailable', 504: 'server timeout'
  },

  MAX_DETAIL = 240,

  CLEAN_MESSAGE = /^[a-z0-9]+(-[a-z0-9]+)*( : [\s\S]*)?$/,

  // lines that are not the error itself: Node warnings, stack frames, hints
  NOISE_LINE = /^(\(node:\d+\)|\(Use `node --trace|at |node:internal|Node\.js v\d|\s*\^+\s*$|file:\/\/|Emitted 'error' event|Warning: )/,

  shortUrl = (url) => {
    try {
      const u = new URL(url), p = u.pathname.length > 40 ? '…' + u.pathname.slice(-40) : u.pathname
      return u.host + p
    } catch (e) {
      return url.length > 60 ? url.slice(0, 60) + '…' : url
    }
  },

  shorten = (str) => {
    const s = str.replace(/https?:\/\/[^\s'")]+/g, shortUrl).replace(/\s+/g, ' ').trim()
    return s.length > MAX_DETAIL ? s.slice(0, MAX_DETAIL) + '…' : s
  },

  // the file an error is about, when Node gives it (e.path) or writes it in the message ("open '/a/b.mp3'")
  pathOf = (e, message) => {
    if (e && typeof e.path === 'string') {
      return e.path
    }
    const m = message.match(/(?:open|stat|lstat|mkdir|rmdir|unlink|rename|copyfile|scandir|access|write|read|rm|cp) '([^']+)'/i)
    return m ? m[1] : null
  },

  join = (key, detail) => detail ? key + ' : ' + shorten(detail) : key,

  fromText = (text, e) => {
    const
      lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '' && !NOISE_LINE.test(l)),
      line = (lines[0] || '').replace(/^(Uncaught )?([A-Za-z]*Error|Exception)( \[[A-Z_]+\])?: /, '')

    if (line === '') {
      return null
    }
    if (CLEAN_MESSAGE.test(line)) {
      return line
    }

    const code = (e && typeof e.code === 'string' && SYSTEM_ERRORS[e.code] ? e.code : null) ||
      (line.match(/\b(E[A-Z_]{3,}|CERT_[A-Z_]+|UNABLE_TO_VERIFY_LEAF_SIGNATURE|DEPTH_ZERO_SELF_SIGNED_CERT|ERR_TLS_CERT_ALTNAME_INVALID|ERR_INVALID_URL)\b/) || [])[1]
    if (code && SYSTEM_ERRORS[code]) {
      const
        [key, detail] = SYSTEM_ERRORS[code],
        // the file, else the server it is about ("getaddrinfo ENOTFOUND feeds.example.com", "connect ECONNREFUSED 1.2.3.4:80")
        target = pathOf(e, line) ||
          (e && typeof e.hostname === 'string' ? e.hostname : null) ||
          (e && typeof e.address === 'string' ? e.address + (e.port ? ':' + e.port : '') : null) ||
          (line.match(/\b(?:E[A-Z_]{3,}) ([^\s,]+)/) || [])[1] || null
      return join(key, detail + (target ? ' — ' + target : ''))
    }

    const http = line.match(/statusCode=(\d{3})(?: : (\S+))?/)
    if (http) {
      const status = parseInt(http[1], 10)
      return join('http-error', 'HTTP ' + status + (HTTP_STATUS[status] ? ' (' + HTTP_STATUS[status] + ')' : '') + (http[2] ? ' — ' + http[2] : ''))
    }
    const unreachable = line.match(/^Unable to connect to : (\S+)/)
    if (unreachable) {
      return join('network-timeout', 'no answer — ' + unreachable[1])
    }
    const reset = line.match(/^Connection reset : (\S+)/)
    if (reset) {
      return join('network-error', 'connection lost while downloading — ' + reset[1])
    }
    return join('unexpected-error', line)
  },

  formatError = (e) => {
    if (e === undefined || e === null || e === '') {
      return 'unexpected-error'
    }
    if (typeof e === 'string') {
      return fromText(e, null) || 'unexpected-error'
    }
    if (e instanceof Error || typeof e.message === 'string') {
      return fromText(e.message || String(e.code || ''), e) || join('unexpected-error', e.name)
    }
    if (typeof e.status === 'number') {
      return fromText('statusCode=' + e.status, null)
    }
    try {
      return join('unexpected-error', JSON.stringify(e))
    } catch (ignored) {
      return 'unexpected-error'
    }
  },

  // first line of the stack that is ours (not node internals): where it happened, for the journal
  whereOf = (e) => {
    if (!e || typeof e.stack !== 'string') {
      return ''
    }
    const frame = e.stack.split('\n').map((l) => l.trim()).find((l) => l.startsWith('at ') && !l.includes('node:internal') && !l.includes('node_modules'))
    if (!frame) {
      return ''
    }
    const m = frame.match(/([^/\\()]+\.m?js):(\d+)/)
    return m ? m[1] + ':' + m[2] : ''
  },

  // failure of a request to a Telmi OS console (Helpers/TelmiRemote.js errors carry the HTTP status)
  wifiFailure = (e) => {
    if (e && e.status === 401) {
      return 'wifi-bad-code'
    }
    if (e && e.local === true) {
      return formatError(e) // decided by Telmi Sync (no room on the console...), already clean
    }
    if (e && typeof e.status === 'number') {
      return join('wifi-console-error', 'HTTP ' + e.status + (e.message ? ' — ' + e.message : ''))
    }
    const message = formatError(e), i = message.indexOf(' : ')
    return join('wifi-unreachable', i === -1 ? message : message.slice(i + 3))
  },

  // a Node warning ("(node:123) DeprecationWarning: …") is not an error: it must never stop a task
  isOnlyNodeWarning = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '')
    .every((l) => /^\(node:\d+\)/.test(l) || /^\(Use `node --trace/.test(l) || /^\(Use `electron --trace/.test(l))

export {formatError, wifiFailure, whereOf, isOnlyNodeWarning, SYSTEM_ERRORS}
