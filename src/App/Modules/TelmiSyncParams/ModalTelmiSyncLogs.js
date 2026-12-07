import {useEffect, useMemo, useRef, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../Components/Modal/ModalTitle.js'
import ModalContent from '../../Components/Modal/ModalContent.js'

import styles from './LibraryLocation.module.scss'

const {ipcRenderer} = window.require('electron')

// Journal of Telmi Sync: last lines, newest at the bottom; filter on errors, copy, open the folder.
function ModalTelmiSyncLogs({onClose}) {
  const
    {getLocale} = useLocale(),
    [lines, setLines] = useState(null),
    [errorsOnly, setErrorsOnly] = useState(false),
    endRef = useRef(),
    shown = useMemo(() => (lines || []).filter((l) => !errorsOnly || / \[(error|warn)] /.test(l)), [lines, errorsOnly])

  useElectronListener('logs-data', (l) => setLines(l), [setLines])
  useElectronEmitter('logs-get', [])
  useEffect(() => {
    if (endRef.current) {
      endRef.current.scrollIntoView()
    }
  }, [shown])

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('logs')}</ModalTitle>
    <div className={styles.buttons}>
      <button className={styles.button} onClick={() => ipcRenderer.send('logs-get')}>{getLocale('logs-refresh')}</button>
      <button className={errorsOnly ? styles.button : styles.buttonSecondary} onClick={() => setErrorsOnly(!errorsOnly)}>
        {errorsOnly ? '✓ ' : ''}{getLocale('logs-errors-only')}
      </button>
      <button className={styles.buttonSecondary} onClick={() => navigator.clipboard.writeText(shown.join('\n'))}>{getLocale('logs-copy')}</button>
      <button className={styles.buttonSecondary} onClick={() => ipcRenderer.send('logs-open-folder')}>{getLocale('logs-open-folder')}</button>
      <button className={styles.buttonSecondary} onClick={() => ipcRenderer.send('logs-clear')}>{getLocale('logs-clear')}</button>
    </div>
    <ModalContent>
      {lines === null && <p>{getLocale('wifi-settings-loading')}</p>}
      {lines !== null && !shown.length && <p>{getLocale('logs-empty')}</p>}
      <pre className={styles.logs}>
        {
          shown.map((l, i) => <div key={i}
                                   className={/ \[error] /.test(l) ? styles.logError : (/ \[warn] /.test(l) ? styles.logWarn : undefined)}>{l}</div>)
        }
        <span ref={endRef}/>
      </pre>
    </ModalContent>
  </ModalLayoutPadded>
}

export default ModalTelmiSyncLogs
