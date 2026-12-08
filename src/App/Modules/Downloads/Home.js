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

// Downloads tab: what is running and waiting, and the downloads that failed (no history of the others).
function Downloads() {
  const
    {getLocale} = useLocale(),
    [downloads, setDownloads] = useState({running: [], waiting: [], failed: []})

  useElectronListener('downloads-data', (d) => setDownloads(d), [setDownloads])
  useElectronEmitter('downloads-get', [])

  const empty = !downloads.running.length && !downloads.waiting.length && !downloads.failed.length

  return <>
    <TopBar currentModule="Downloads"/>
    <AppContainer>
      <div className={styles.page}>
        <StoragePanel/>
        {empty && <p className={styles.empty}>{getLocale('downloads-empty')}</p>}
        {
          downloads.running.length > 0 && <section className={styles.section}>
            <h2 className={styles.title}>{getLocale('downloads-running')}</h2>
            {
              downloads.running.map((d) => <div key={d.task} className={styles.row}>
                <div className={styles.rowMain}>
                  <span className={styles.rowTitle}>{d.title}</span>
                  <span className={styles.rowInfo}>{getLocale('downloads-kind-' + d.task)}</span>
                  <ProgressBar className={styles.progress} current={d.current} total={d.total}/>
                  <span className={styles.rowInfo}>{getLocale(d.message)} · {d.current}/{d.total}</span>
                </div>
                {
                  !NOT_CANCELLABLE.includes(d.task) &&
                  <button className={styles.button} onClick={() => ipcRenderer.send(d.task + '-cancel')}>{getLocale('cancel')}</button>
                }
              </div>)
            }
          </section>
        }
        {
          downloads.waiting.length > 0 && <section className={styles.section}>
            <h2 className={styles.title}>{getLocale('downloads-waiting', downloads.waiting.length)}</h2>
            <ul className={styles.list}>
              {downloads.waiting.map((d, i) => <li key={d.task + i}>{d.title}</li>)}
            </ul>
          </section>
        }
        {
          downloads.failed.length > 0 && <section className={styles.section}>
            <div className={styles.titleRow}>
              <h2 className={styles.title}>{getLocale('downloads-failed', downloads.failed.length)}</h2>
              {downloads.failed.some((d) => d.retryable) && <button className={styles.buttonPrimary}
                      onClick={() => [...new Set(downloads.failed.filter((d) => d.retryable).map((d) => d.task))].forEach((task) => ipcRenderer.send(task + '-retry'))}>
                {getLocale('downloads-retry-all')}
              </button>}
            </div>
            <p className={styles.help}>{getLocale('downloads-failed-help')}</p>
            {
              downloads.failed.map((d, i) => <div key={d.task + i} className={styles.row}>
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
          </section>
        }
      </div>
    </AppContainer>
  </>
}

export default Downloads
