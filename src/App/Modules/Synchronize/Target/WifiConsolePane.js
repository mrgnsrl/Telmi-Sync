import {useCallback} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../../Components/Modal/ModalHooks.js'
import ButtonIconAnglesLeft from '../../../Components/Buttons/Icons/ButtonIconAnglesLeft.js'
import ButtonIconGear from '../../../Components/Buttons/Icons/ButtonIconGear.js'
import ButtonIconWifi from '../../../Components/Buttons/Icons/ButtonIconWifi.js'
import ButtonIconGeneric from '../../../Components/Buttons/Icons/ButtonIconGeneric.js'
import ModalWifiConsoles from '../Stories/ModalWifiConsoles.js'
import ModalWifiConsoleParams from '../Stories/ModalWifiConsoleParams.js'
import ModalWifiConsoleStats from '../Stories/ModalWifiConsoleStats.js'
import TargetSelector from './TargetSelector.js'
import ModalElectronTaskVisualizer from '../../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'

import syncStyles from '../Synchronize.module.scss'
import styles from './Target.module.scss'

const
  {ipcRenderer} = window.require('electron'),
  toGigabytes = (bytes) => (bytes / 1073741824).toFixed(1)

// Right-hand pane when a Wi-Fi console is chosen: its content, settings, and the transfer button.
function WifiConsolePane({console: c, onTransfer, children}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    open = useCallback((render) => addModal((key) => {
      const modal = render(key, () => {
        rmModal(modal)
        ipcRenderer.send('wifi-consoles-get')
      })
      return modal
    }), [addModal, rmModal])

  return <>
    <div className={syncStyles.telmiOS}>
      <h2 className={syncStyles.telmiOSTitle}>
        <span className={styles.titleLeft}><TargetSelector/></span>
        <span className={syncStyles.telmiOSTitleIcons}>
          {
            c.online && c.pairingSupported &&
            <ButtonIconGeneric className={syncStyles.telmiOSTitleIcon}
                               icon={''}
                               title={getLocale('wifi-stats')}
                               onClick={() => open((key, close) => <ModalWifiConsoleStats key={key} console={c} onClose={close}/>)}/>
          }
          {
            c.online &&
            <ButtonIconGear className={syncStyles.telmiOSTitleIcon}
                            title={getLocale('wifi-settings')}
                            onClick={() => open((key, close) => <ModalWifiConsoleParams key={key} console={c} onSaved={() => {}} onClose={close}/>)}/>
          }
          <ButtonIconWifi className={syncStyles.telmiOSTitleIcon}
                          title={getLocale('wifi-consoles')}
                          onClick={() => open((key, close) => <ModalWifiConsoles key={key} onClose={close}/>)}/>
        </span>
      </h2>
      {
        c.online
          ? <p className={styles.summary}>
            {c.battery >= 0 && getLocale('wifi-battery', c.battery) + ' · '}
            {c.freeSpace !== null && getLocale('wifi-free-space', toGigabytes(c.freeSpace), toGigabytes(c.totalSpace)) + ' · '}
            {getLocale('wifi-telmios-version', c.version || '?')}
            {c.updatePending && ' · ' + getLocale('wifi-telmios-update-pending')}
          </p>
          : <div className={styles.offline}>
            <p>{getLocale(c.error || 'wifi-unreachable')}</p>
            <p className={styles.muted}>{getLocale('sync-target-offline-help')}</p>
          </div>
      }
      {
        c.online && c.updateAvailable &&
        <div className={styles.update}>
          <button className={styles.updateButton}
                  onClick={() => open((key, close) => <ModalElectronTaskVisualizer key={key}
                                                                                   taskName="telmios-wifi-update"
                                                                                   taskCancellable={true}
                                                                                   dataSent={[c.host, c.token, c.name || c.host]}
                                                                                   onClose={close}/>)}>
            {getLocale('wifi-telmios-update', c.latestVersion)}
          </button>
        </div>
      }
      {c.online && children}
    </div>
    {
      c.online && onTransfer &&
      <ButtonIconAnglesLeft className={syncStyles.buttonTransfer}
                            title={getLocale('wifi-send-selection-to', c.name || c.host)}
                            onClick={onTransfer}/>
    }
  </>
}

export default WifiConsolePane
