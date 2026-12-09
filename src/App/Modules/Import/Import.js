import { useCallback, useEffect, useState } from 'react'
import DropFiles from '../../Components/DropFiles/DropFiles.js'
import { useLocale } from '../../Components/Locale/LocaleHooks.js'

import styles from './Import.module.scss'

const {ipcRenderer} = window.require('electron')

// Dropped files are imported in the background (followed in "Téléchargements"): a short notice, nothing blocks.
function Import ({children}) {
  const
    {getLocale} = useLocale(),
    [notice, setNotice] = useState(null),
    onFilesDropped = useCallback(
      (filesPath) => {
        ipcRenderer.send('import', filesPath)
        setNotice(getLocale('import-background', filesPath.length))
      },
      [getLocale, setNotice]
    )

  useEffect(() => {
    if (notice === null) {
      return
    }
    const t = setTimeout(() => setNotice(null), 5000)
    return () => clearTimeout(t)
  }, [notice, setNotice])

  return <DropFiles onFilesDropped={onFilesDropped}>
    {children}
    {notice !== null && <div className={styles.notice} onClick={() => setNotice(null)}>{notice}</div>}
  </DropFiles>
}

export default Import
