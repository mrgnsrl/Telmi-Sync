// What the "Téléchargements" tab shows: downloads, pack builds and transfers (SD card and Wi-Fi), whatever window
// started them. Fed by the progress messages the tasks already send to the window (<task>-task / -waiting / -error).
const
  TRACKED = /^(store-download|store-build|season-packs-build|packs-repair|stories-transfer|musics-transfer|stories-transfer-wifi|music-transfer-wifi|telmios-update|telmios-wifi-update|free-music-download|stories-import|music-import)-(task|waiting|error)$/,
  // these keep their failed items themselves (Stores.js, TelmiWifi.js) and can retry them
  RETRYABLE = ['store-download', 'store-build', 'season-packs-build', 'stories-transfer-wifi'],
  running = {},
  waiting = {},
  errors = []

const failedProviders = []

const
  // Stores.js and TelmiWifi.js give the failed items they can retry
  setFailedProvider = (provider) => {
    failedProviders.push(provider)
  },

  // true when the message concerns a tracked task (the tab must then be refreshed)
  trackTask = (channel, args) => {
    const match = TRACKED.exec(channel)
    if (match === null) {
      return false
    }
    const task = match[1]
    if (match[2] === 'task') {
      const [title, message, current, total] = args
      if (title === '' && message === '' && !current && !total) {
        delete running[task]
        delete waiting[task]
      } else {
        running[task] = {task, title, message, current, total}
      }
    } else if (match[2] === 'waiting') {
      waiting[task] = (args[0] || []).map((x) => typeof x === 'string' ? x : (x.title || x.name || x.id || ''))
    } else if (!RETRYABLE.includes(task)) {
      errors.push({task, title: args[0] || '', error: args[1] || '', retryable: false})
      errors.splice(0, Math.max(0, errors.length - 50)) // the 50 latest failures
    }
    return true
  },

  dismissError = (task, title) => {
    const i = errors.findIndex((e) => e.task === task && e.title === title)
    if (i >= 0) {
      errors.splice(i, 1)
    }
  },

  tasksSnapshot = () => ({
    running: Object.values(running),
    waiting: Object.entries(waiting).flatMap(([task, titles]) => titles.map((title) => ({task, title}))),
    failed: [...failedProviders.flatMap((provider) => provider()).map((f) => ({...f, retryable: true})), ...errors]
  })

export {RETRYABLE, setFailedProvider, trackTask, dismissError, tasksSnapshot}
