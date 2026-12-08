import {useEffect, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import {useTelmiOS} from '../../Components/TelmiOS/TelmiOSHooks.js'

import styles from './Downloads.module.scss'

const
  {ipcRenderer} = window.require('electron'),
  GB = 1e9,
  // the computer: downloads stop under 2 GB (Stores.js), warned from 5 GB; a console or an SD card: from 500 MB
  levelOf = (free, computer) => computer
    ? (free < 2 * GB ? 'critical' : (free < 5 * GB ? 'low' : 'ok'))
    : (free < 0.1 * GB ? 'critical' : (free < 0.5 * GB ? 'low' : 'ok')),
  toGB = (bytes) => (Math.round(bytes / GB * 10) / 10).toLocaleString()

function StorageRow({label, free, total, computer}) {
  const {getLocale} = useLocale(), level = levelOf(free, computer)
  return <div className={styles.storageRow}>
    <div className={styles.storageHead}>
      <span className={styles.rowTitle}>{label}</span>
      <span className={styles.rowInfo}>{getLocale('storage-free', toGB(free), toGB(total))}</span>
    </div>
    <div className={styles.storageBar}>
      <div className={styles.storageUsed + ' ' + styles['storage-' + level]}
           style={{width: (total > 0 ? Math.min(100, Math.max(0, (total - free) / total * 100)) : 0) + '%'}}/>
    </div>
    {level !== 'ok' && <span className={styles.error}>{getLocale('storage-' + level + (computer ? '-computer' : '-device'))}</span>}
  </div>
}

// Free space of everything Telmi Sync writes on: the library (and temporary folder), the SD card plugged in,
// the Wi-Fi consoles. A warning shows before downloads or transfers stop for lack of room.
function StoragePanel() {
  const
    {getLocale} = useLocale(),
    telmiOS = useTelmiOS(),
    [storage, setStorage] = useState(null),
    [consoles, setConsoles] = useState([])

  useElectronListener('storage-data', (s) => setStorage(s), [setStorage])
  useElectronListener('wifi-consoles-data', (c) => setConsoles(c), [setConsoles])
  useEffect(() => {
    const ask = () => {
      ipcRenderer.send('storage-get')
      ipcRenderer.send('wifi-consoles-get')
    }
    ask()
    const timer = setInterval(ask, 30000)
    return () => clearInterval(timer)
  }, [])

  const onlineConsoles = consoles.filter((c) => c.online && typeof c.freeSpace === 'number' && typeof c.totalSpace === 'number')

  return <section className={styles.section}>
    <h2 className={styles.groupTitle}>{getLocale('storage-title')}</h2>
    {storage !== null && storage.library === null &&
      <span className={styles.error}>{getLocale('library-missing')} ({storage.libraryPath})</span>}
    {storage !== null && storage.library !== null &&
      <StorageRow label={getLocale('storage-library')} free={storage.library.free} total={storage.library.total} computer={true}/>}
    {storage !== null && storage.tmp !== null &&
      <StorageRow label={getLocale('storage-tmp')} free={storage.tmp.free} total={storage.tmp.total} computer={true}/>}
    {telmiOS.diskusage && typeof telmiOS.diskusage.available === 'number' &&
      <StorageRow label={getLocale('storage-sd')} free={telmiOS.diskusage.available} total={telmiOS.diskusage.total} computer={false}/>}
    {onlineConsoles.map((c) => <StorageRow key={c.host}
                                          label={getLocale('storage-console', c.name || c.host)}
                                          free={c.freeSpace}
                                          total={c.totalSpace}
                                          computer={false}/>)}
  </section>
}

export default StoragePanel
