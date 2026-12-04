import {useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'

import styles from '../Stories/WifiConsoles.module.scss'

// Telmi OS logs (debug mode) read from the SD card.
function ModalTelmiOSLogs({telmiOS, onClose}) {
  const
    {getLocale} = useLocale(),
    [logs, setLogs] = useState(null)

  useElectronListener('telmios-logs-data', (data) => setLogs(data), [setLogs])
  useElectronEmitter('telmios-logs-get', [telmiOS])

  const files = logs === null ? [] : Object.entries(logs.files || {})

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-logs')}</ModalTitle>
    <ModalContent>
      {logs === null && <p>{getLocale('wifi-settings-loading')}</p>}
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

export default ModalTelmiOSLogs
