import {useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import TopBar from '../../Layout/TopBar/TopBar.js'
import AppContainer from '../../Layout/Container/AppContainer.js'
import ProgressBar from '../../Components/ProgressBar/ProgressBar.js'
import StoragePanel from './StoragePanel.js'

import styles from './Downloads.module.scss'

const
  {ipcRenderer} = window.require('electron'),
  // copies to the SD card and its update cannot be stopped halfway
  NOT_CANCELLABLE = ['stories-transfer', 'musics-transfer', 'telmios-update', 'free-music-download']

// three groups, each with what is running, waiting and failed
const GROUPS = [
  {key: 'stories', tasks: ['store-download', 'store-build', 'season-packs-build']},
  {key: 'music', tasks: ['free-music-download']},
  {key: 'consoles', tasks: ['stories-transfer', 'musics-transfer', 'stories-transfer-wifi', 'music-transfer-wifi', 'telmios-update', 'telmios-wifi-update']}
]

function DownloadsGroup({group, running, waiting, failed}) {
  const {getLocale} = useLocale()
  if (!running.length && !waiting.length && !failed.length) {
    return null
  }
  return <section className={styles.section}>
    <h2 className={styles.groupTitle}>{getLocale('downloads-group-' + group.key)}</h2>
    {
      running.length > 0 && <>
        <h3 className={styles.title}>{getLocale('downloads-running')}</h3>
        {
          running.map((d) => <div key={d.task} className={styles.row}>
            <div className={styles.rowMain}>
              <span className={styles.rowTitle}>{d.title}</span>
              <span className={styles.rowInfo}>{getLocale('downloads-kind-' + d.task)}</span>
              <ProgressBar className={styles.progress} current={d.current} total={d.total}/>
              <span className={styles.rowInfo}>{getLocale(d.message)}{d.total > 0 ? ' · ' + d.current + '/' + d.total : ''}</span>
            </div>
            {
              !NOT_CANCELLABLE.includes(d.task) &&
              <button className={styles.button} onClick={() => ipcRenderer.send(d.task + '-cancel')}>{getLocale('cancel')}</button>
            }
          </div>)
        }
      </>
    }
    {
      waiting.length > 0 && <>
        <h3 className={styles.title}>{getLocale('downloads-waiting', waiting.length)}</h3>
        <ul className={styles.list}>
          {waiting.map((d, i) => <li key={d.task + i}>{d.title}</li>)}
        </ul>
      </>
    }
    {
      failed.length > 0 && <>
        <div className={styles.titleRow}>
          <h3 className={styles.title}>{getLocale('downloads-failed', failed.length)}</h3>
          {failed.some((d) => d.retryable) && <button className={styles.buttonPrimary}
                  onClick={() => [...new Set(failed.filter((d) => d.retryable).map((d) => d.task))].forEach((task) => ipcRenderer.send(task + '-retry'))}>
            {getLocale('downloads-retry-all')}
          </button>}
        </div>
        <p className={styles.help}>{getLocale('downloads-failed-help')}</p>
        {
          failed.map((d, i) => <div key={d.task + i} className={styles.row}>
            <div className={styles.rowMain}>
              <span className={styles.rowTitle}>{d.title}</span>
              <span className={styles.rowInfo}>{getLocale('downloads-kind-' + d.task)}</span>
              {d.error && <span className={styles.error}>{getLocale(d.error)}</span>}
            </div>
            {
              d.retryable &&
              <button className={styles.buttonPrimary} onClick={() => ipcRenderer.send(d.task + '-retry', d.title)}>
                {getLocale('background-tasks-retry')}
              </button>
            }
            <button className={styles.button} onClick={() => ipcRenderer.send('downloads-dismiss', d.task, d.title)}>
              {getLocale('downloads-dismiss')}
            </button>
          </div>)
        }
      </>
    }
  </section>
}

// Downloads tab: free space, then stories, music and transfers to the consoles, each with what is running and
// waiting, and what failed (no history of the others).
function Downloads() {
  const
    {getLocale} = useLocale(),
    [downloads, setDownloads] = useState({running: [], waiting: [], failed: []})

  useElectronListener('downloads-data', (d) => setDownloads(d), [setDownloads])
  useElectronEmitter('downloads-get', [])

  const
    empty = !downloads.running.length && !downloads.waiting.length && !downloads.failed.length,
    // a task not listed in a group (added later) still shows, with the transfers
    groupOf = (task) => GROUPS.find((g) => g.tasks.includes(task)) || GROUPS[GROUPS.length - 1]

  return <>
    <TopBar currentModule="Downloads"/>
    <AppContainer>
      <div className={styles.page}>
        <StoragePanel/>
        {empty && <p className={styles.empty}>{getLocale('downloads-empty')}</p>}
        {
          GROUPS.map((g) => <DownloadsGroup key={g.key}
                                            group={g}
                                            running={downloads.running.filter((d) => groupOf(d.task) === g)}
                                            waiting={downloads.waiting.filter((d) => groupOf(d.task) === g)}
                                            failed={downloads.failed.filter((d) => groupOf(d.task) === g)}/>)
        }
      </div>
    </AppContainer>
  </>
}

export default Downloads
