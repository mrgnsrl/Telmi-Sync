import {useMemo, useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextCheck from '../../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'

import styles from './WifiConsoles.module.scss'

const
  {ipcRenderer} = window.require('electron'),
  toMB = (bytes) => Math.round(bytes / 1e6).toLocaleString(),
  formatDate = (ms) => ms ? new Date(ms).toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'}) : ''

// Stories present twice in the library: grouped, the most recent of each group kept, the others ticked for deletion.
function ModalStoriesDuplicates({onClose}) {
  const
    {getLocale} = useLocale(),
    [groups, setGroups] = useState(null),
    [toDelete, setToDelete] = useState({}),
    selected = useMemo(
      () => (groups || []).flatMap((g) => g.stories).filter((s) => toDelete[s.path]),
      [groups, toDelete]
    )

  useElectronListener('local-stories-duplicates-data', (data) => {
    setGroups(data)
    setToDelete(Object.fromEntries(data.flatMap((g) => g.stories.filter((s) => !s.keep).map((s) => [s.path, true]))))
  }, [setGroups, setToDelete])
  useElectronEmitter('local-stories-duplicates-get', [])

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('stories-duplicates')}</ModalTitle>
    <ModalContent>
      {groups === null && <p>{getLocale('stories-duplicates-searching')}</p>}
      {groups !== null && !groups.length && <p>{getLocale('stories-duplicates-none')}</p>}
      {groups !== null && groups.length > 0 && <p>{getLocale('stories-duplicates-help')}</p>}
      {
        (groups || []).map((g, i) => <div key={i} className={styles.duplicateGroup}>
          <p className={styles.duplicateReason}>{g.reasons.map((r) => getLocale('stories-duplicates-' + r)).join(' · ')}</p>
          {
            g.stories.map((s) => <label key={s.path} className={styles.duplicateRow}>
              <input type="checkbox"
                     checked={toDelete[s.path] === true}
                     onChange={(e) => setToDelete((d) => ({...d, [s.path]: e.target.checked}))}/>
              <span className={styles.duplicateTitle}>{s.title}</span>
              <span className={styles.duplicateInfo}>
                {getLocale('stories-duplicates-info', s.episodes, toMB(s.size), formatDate(s.mtime))}
              </span>
            </label>)
          }
        </div>)
      }
    </ModalContent>
    {
      selected.length > 0 && <ButtonsContainer>
        <ButtonIconTextCheck text={getLocale('stories-duplicates-delete', selected.length, toMB(selected.reduce((a, s) => a + s.size, 0)))}
                             rounded={true}
                             onClick={() => {
                               ipcRenderer.send('local-stories-delete', selected.map((s) => ({path: s.path})))
                               onClose()
                             }}/>
      </ButtonsContainer>
    }
  </ModalLayoutPadded>
}

export default ModalStoriesDuplicates
