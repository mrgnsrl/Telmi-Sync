import {useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'

import styles from './WifiConsoles.module.scss'

// Logs written by Telmi OS when the debug mode is on (.tmp_update/logs), read over Wi-Fi.
function ModalWifiConsoleLogs({console: c, onClose}) {
  const
    {getLocale} = useLocale(),
    [logs, setLogs] = useState(null),
    [error, setError] = useState(null)

  useElectronListener(
    'wifi-console-logs-data',
    (host, data, err) => {
      if (host === c.host) {
        setLogs(data)
        setError(err)
      }
    },
    [c.host, setLogs, setError]
  )
  useElectronEmitter('wifi-console-logs-get', [c.host])

  const files = logs === null ? [] : Object.entries(logs.files || {})

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-logs')} — {c.name || c.host}</ModalTitle>
    <ModalContent>
      {error !== null && <p className={styles.error}>{getLocale(error)}</p>}
      {logs === null && error === null && <p>{getLocale('wifi-settings-loading')}</p>}
      {logs !== null && !logs.debugLogs && <p className={styles.warn}>{getLocale('wifi-logs-debug-off')}</p>}
      {logs !== null && !files.length && <p>{getLocale('wifi-logs-empty')}</p>}
      {
        files.map(([name, text]) => <div key={name}>
          <h4>{name}</h4>
          <pre className={styles.logs}>{text}</pre>
        </div>)
      }
    </ModalContent>
  </ModalLayoutPadded>
}

export default ModalWifiConsoleLogs
