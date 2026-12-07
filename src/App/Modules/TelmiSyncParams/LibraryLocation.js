import {useCallback, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../Components/Modal/ModalHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../Components/Modal/ModalTitle.js'
import ModalContent from '../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextCheck from '../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'
import ButtonIconTextXMark from '../../Components/Buttons/IconsTexts/ButtonIconTextXMark.js'
import ModalElectronTaskVisualizer from '../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'
import ModalTelmiSyncLogs from './ModalTelmiSyncLogs.js'

import styles from './LibraryLocation.module.scss'

const {ipcRenderer} = window.require('electron')

// Where the stories and the music are kept: the computer (default) or another folder, e.g. an external disk.
function LibraryLocation() {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    [location, setLocation] = useState(null),

    startMove = useCallback((root, move) => addModal((key) => {
      const modal = <ModalElectronTaskVisualizer key={key}
                                                 taskName="library-move"
                                                 dataSent={[root, move]}
                                                 onClose={() => {
                                                   rmModal(modal)
                                                   ipcRenderer.send('library-location-get')
                                                 }}/>
      return modal
    }), [addModal, rmModal]),

    askMove = useCallback((root) => addModal((key) => {
      const close = () => rmModal(modal)
      const modal = <ModalLayoutPadded key={key} isClosable={true} onClose={close}>
        <ModalTitle>{getLocale('library-move-title')}</ModalTitle>
        <ModalContent>
          <p>{getLocale('library-move-question', root === null ? getLocale('library-default') : root)}</p>
        </ModalContent>
        <ButtonsContainer>
          <ButtonIconTextXMark text={getLocale('library-switch-only')}
                               rounded={true}
                               onClick={() => {
                                 close()
                                 startMove(root, false)
                               }}/>
          <ButtonIconTextCheck text={getLocale('library-move-content')}
                               rounded={true}
                               onClick={() => {
                                 close()
                                 startMove(root, true)
                               }}/>
        </ButtonsContainer>
      </ModalLayoutPadded>
      return modal
    }), [addModal, rmModal, getLocale, startMove])

  useElectronListener('library-location-data', (l) => setLocation(l), [setLocation])
  useElectronListener('library-location-chosen', (root) => root !== null && askMove(root), [askMove])
  useElectronEmitter('library-location-get', [])

  if (location === null) {
    return null
  }

  return <div className={styles.container}>
    <h3 className={styles.title}>{getLocale('library-location')}</h3>
    <p className={styles.path}>{location.current === location.default ? getLocale('library-default') + ' (' + location.default + ')' : location.current}</p>
    {location.missing && <p className={styles.warning}>{getLocale('library-missing', location.configured)}</p>}
    <div className={styles.buttons}>
      <button className={styles.button} onClick={() => ipcRenderer.send('library-location-choose')}>{getLocale('library-choose')}</button>
      {
        location.configured !== null &&
        <button className={styles.buttonSecondary} onClick={() => askMove(null)}>{getLocale('library-back-default')}</button>
      }
    </div>
    <p className={styles.help}>{getLocale('library-help')}</p>

    <h3 className={styles.title}>{getLocale('library-tmp')}</h3>
    <p className={styles.path}>{location.tmpConfigured !== null && !location.tmpMissing ? location.tmpCurrent : getLocale('library-tmp-default') + ' (' + location.tmpCurrent + ')'}</p>
    {location.tmpMissing && <p className={styles.warning}>{getLocale('library-missing', location.tmpConfigured)}</p>}
    <div className={styles.buttons}>
      <button className={styles.button} onClick={() => ipcRenderer.send('library-tmp-choose')}>{getLocale('library-choose')}</button>
      {
        location.tmpConfigured !== null &&
        <button className={styles.buttonSecondary} onClick={() => ipcRenderer.send('library-tmp-reset')}>{getLocale('library-tmp-back')}</button>
      }
    </div>
    <p className={styles.help}>{getLocale('library-tmp-help')}</p>

    <h3 className={styles.title}>{getLocale('logs')}</h3>
    <div className={styles.buttons}>
      <button className={styles.button}
              onClick={() => addModal((key) => {
                const modal = <ModalTelmiSyncLogs key={key} onClose={() => rmModal(modal)}/>
                return modal
              })}>
        {getLocale('logs-show')}
      </button>
    </div>
  </div>
}

export default LibraryLocation
