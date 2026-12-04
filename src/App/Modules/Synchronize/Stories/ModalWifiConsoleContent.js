import {useCallback} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../../Components/Modal/ModalHooks.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ModalDialogConfirm from '../../../Components/Modal/Templates/ModalDialogs/ModalDialogConfirm.js'

import styles from './WifiConsoles.module.scss'

const {ipcRenderer} = window.require('electron')

// Stories and tracks on a console reached over Wi-Fi, with deletion.
function ModalWifiConsoleContent({console: c, onClose}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    tracks = (c.music || []).filter((f) => f.toLowerCase().endsWith('.mp3')).sort(),

    onDelete = useCallback(
      (label, paths) => addModal((key) => {
        const modal = <ModalDialogConfirm key={key}
                                          title={getLocale('wifi-delete')}
                                          message={getLocale('wifi-delete-confirm', label)}
                                          onConfirm={() => ipcRenderer.send('wifi-console-delete', c.host, paths)}
                                          onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal, getLocale, c.host]
    )

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-content')} — {c.name || c.host}</ModalTitle>
    <ModalContent>
      <h4>{getLocale('wifi-content-stories', (c.stories || []).length)}</h4>
      <ul className={styles.list}>
        {
          (c.stories || []).map((s) => <li key={s.dir} className={styles.contentRow}>
            <span>{s.title || s.dir}</span>
            <button className={styles.remove}
                    title={getLocale('wifi-delete')}
                    onClick={() => onDelete(s.title || s.dir, ['Stories/' + s.dir])}>×</button>
          </li>)
        }
      </ul>
      <h4>{getLocale('wifi-content-music', tracks.length)}</h4>
      <ul className={styles.list}>
        {
          tracks.map((f) => {
            const id = f.slice(0, -4)
            return <li key={f} className={styles.contentRow}>
              <span>{id.split('_').slice(-1)[0] || id} <small className={styles.host}>{id.split('_').slice(0, 2).join(' · ')}</small></span>
              <button className={styles.remove}
                      title={getLocale('wifi-delete')}
                      onClick={() => onDelete(id, ['Music/' + f, ...((c.music || []).includes(id + '.png') ? ['Music/' + id + '.png'] : [])])}>×</button>
            </li>
          })
        }
      </ul>
      <p className={styles.host}>{getLocale('wifi-content-refresh')}</p>
    </ModalContent>
  </ModalLayoutPadded>
}

export default ModalWifiConsoleContent
