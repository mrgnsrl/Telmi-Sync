import {useCallback} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../../Components/Modal/ModalHooks.js'

import ModalTelmiOSCardMakerForm from './TelmiOSCardMaker/ModalTelmiOSCardMakerForm.js'
import ModalWifiConsoles from '../Stories/ModalWifiConsoles.js'
import TargetSelector from '../Target/TargetSelector.js'

import styles from '../Synchronize.module.scss'


function TelmiOSNotDetected() {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    onCreateCard = useCallback(() => {
      addModal((key) => {
        const modal = <ModalTelmiOSCardMakerForm key={key} onClose={() => rmModal(modal)}/>
        return modal
      })
    }, [addModal, rmModal]),
    onWifi = useCallback(() => {
      addModal((key) => {
        const modal = <ModalWifiConsoles key={key} onClose={() => rmModal(modal)}/>
        return modal
      })
    }, [addModal, rmModal])


  return <div className={styles.telmiOSInactive}>
    <div className={styles.targetRow}><TargetSelector/></div>
    <h2 className={styles.telmiOSTitle}>
        <span className={styles.telmiOSTitleText}>
          {getLocale('telmios-not-detected')}
        </span>
    </h2>
    <div className={styles.telmiOSInactiveArea}>
      <button className={styles.telmiOSNewCard} onClick={onCreateCard}>
        <i className={styles.telmiOSNewCardIcon}>{'\uf7c2'}</i>
        <span className={styles.telmiOSNewCardText}>{getLocale('telmios-cardmaker-create')}</span>
      </button>
      <button className={styles.telmiOSWifiButton} onClick={onWifi}>
        <i className={styles.telmiOSNewCardIcon}>{'\uf1eb'}</i>
        <span className={styles.telmiOSNewCardText}>{getLocale('wifi-consoles')}</span>
      </button>
    </div>
  </div>
}

export default TelmiOSNotDetected
