import {useCallback, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../Components/Modal/ModalHooks.js'

import {routeSynchronize} from '../../Modules/Synchronize/Routes.js'
import {routeStores} from '../../Modules/Stores/Routes.js'
import {routeStudio} from '../../Modules/Studio/Routes.js'
import {routeRSSFeed} from '../../Modules/RSSFeed/Routes.js'
import {routeAndroidApp} from '../../Modules/AndroidApp/Routes.js'
import {routeDownloads} from '../../Modules/Downloads/Routes.js'
import {routeFreeMusic} from '../../Modules/FreeMusic/Routes.js'
import ButtonIconTextMusic from '../../Components/Buttons/IconsTexts/ButtonIconTextMusic.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import ButtonIconTextDownload from '../../Components/Buttons/IconsTexts/ButtonIconTextDownload.js'

import ButtonIconXMark from '../../Components/Buttons/Icons/ButtonIconXMark.js'
import ButtonIconWindow from '../../Components/Buttons/Icons/ButtonIconWindow.js'
import ButtonIconWindowMinimize from '../../Components/Buttons/Icons/ButtonIconWindowMinimize.js'
import ButtonIconTextArrowLeftRight from '../../Components/Buttons/IconsTexts/ButtonIconTextArrowLeftRight.js'
import ButtonIconTextStore from '../../Components/Buttons/IconsTexts/ButtonIconTextStore.js'
import ButtonIconTextRSSFeed from '../../Components/Buttons/IconsTexts/ButtonIconTextRSSFeed.js'
import ButtonIconTextMicrophone from '../../Components/Buttons/IconsTexts/ButtonIconTextMicrophone.js'
import ButtonIconGear from '../../Components/Buttons/Icons/ButtonIconGear.js'
import TopButtonNavigation from './TopButtonNavigation.js'
import ButtonLangChooser from '../../Components/Locale/ButtonLangChooser.js'
import ButtonUpdate from './ButtonUpdate.js'
import ModalTelmiSyncParamsForm from '../../Modules/TelmiSyncParams/ModalTelmiSyncParamsForm.js'
import ButtonIconTextSmartphone from '../../Components/Buttons/IconsTexts/ButtonIconTextSmartphone.js'

import LogoTelmi from '../../Assets/Images/logo-telmi.svg'

import styles from './TopBar.module.scss'

const {ipcRenderer} = window.require('electron')

function TopBar({currentModule}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    [downloads, setDownloads] = useState({running: [], waiting: [], failed: []}),
    downloadsCount = downloads.running.length + downloads.waiting.length,
    onMaximize = useCallback(() => ipcRenderer.send('window-maximize'), []),
    onMinimize = useCallback(() => ipcRenderer.send('window-minimize'), []),
    onClose = useCallback(() => ipcRenderer.send('close'), []),
    onParameters = useCallback(
      () => {
        addModal((key) => {
          const modal = <ModalTelmiSyncParamsForm key={key}
                                                  onClose={() => rmModal(modal)}/>
          return modal
        })
      },
      [addModal, rmModal]
    )

  useElectronListener('downloads-data', (d) => setDownloads(d), [setDownloads])
  useElectronEmitter('downloads-get', [])

  return <div className={styles.container}>
    <div className={styles.navigation}>
      <img src={LogoTelmi} className={styles.logo} alt="Telmi logo"/>
      <ul className={[styles.buttons, styles.buttonsNavigation].join(' ')}>
        <TopButtonNavigation buttonComponent={ButtonIconTextArrowLeftRight}
                             text={getLocale('synchronize')}
                             route={routeSynchronize}
                             currentModule={currentModule}/>
        <TopButtonNavigation buttonComponent={ButtonIconTextStore}
                             text={getLocale('stores')}
                             route={routeStores}
                             currentModule={currentModule}/>
        <TopButtonNavigation buttonComponent={ButtonIconTextRSSFeed}
                             text={getLocale('podcasts')}
                             route={routeRSSFeed}
                             currentModule={currentModule}/>
        {currentModule === routeStudio.module && <TopButtonNavigation buttonComponent={ButtonIconTextMicrophone}
                                                                      text={getLocale('studio')}
                                                                      route={routeStudio}
                                                                      currentModule={currentModule}
                                                                      clickable={false}/>}
        <TopButtonNavigation buttonComponent={ButtonIconTextMusic}
                             text={getLocale('free-music')}
                             route={routeFreeMusic}
                             currentModule={currentModule}/>
        <TopButtonNavigation buttonComponent={ButtonIconTextDownload}
                             text={getLocale('downloads') + (downloadsCount ? ' (' + downloadsCount + ')' : '') + (downloads.failed.length ? ' ⚠' : '')}
                             route={routeDownloads}
                             currentModule={currentModule}/>
        <TopButtonNavigation buttonComponent={ButtonIconTextSmartphone}
                             text={getLocale('android-app')}
                             route={routeAndroidApp}
                             currentModule={currentModule}/>
      </ul>
    </div>
    <ul className={styles.buttons}>
      <li><ButtonUpdate/></li>
      <li><ButtonLangChooser/></li>
      <li><ButtonIconGear title={getLocale('telmi-sync-parameters', '')}
                          onClick={onParameters}/></li>
      <li><ButtonIconWindowMinimize title={getLocale('minimize-window')}
                                    onClick={onMinimize}/></li>
      <li><ButtonIconWindow title={getLocale('maximize-window')}
                            onClick={onMaximize}/></li>
      <li><ButtonIconXMark title={getLocale('close-app')}
                           onClick={onClose}/></li>
    </ul>
  </div>
}

export default TopBar
