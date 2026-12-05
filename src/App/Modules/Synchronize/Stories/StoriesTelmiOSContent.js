import { useCallback, useMemo, useState } from 'react'
import { useTelmiOS } from '../../../Components/TelmiOS/TelmiOSHooks.js'
import { useModal } from '../../../Components/Modal/ModalHooks.js'

import StoriesTable from './StoriesTable.js'
import ModalStoriesTransfer from './ModalStoriesTransfer.js'
import TelmiOSLayout from '../TelmiOS/TelmiOSLayout.js'
import WifiConsolePane from '../Target/WifiConsolePane.js'
import ModalElectronTaskVisualizer from '../../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'
import { useTarget } from '../Target/TargetProvider.js'
import { useLocalStories } from '../../../Components/LocalStories/LocalStoriesHooks.js'

import styles from '../Synchronize.module.scss'

const {ipcRenderer} = window.require('electron')

function StoriesTelmiOSContent ({selectedLocalStories, setSelectedLocalStories}) {
  const
    {addModal, rmModal} = useModal(),
    telmiOS = useTelmiOS(),
    [selectedTelmiOSStories, setSelectedTelmiOSStories] = useState([]),
    {console: wifiConsole} = useTarget(),
    localStories = useLocalStories(),
    // stories of the Wi-Fi console, with the cover / category of the same pack on the computer
    consoleStories = useMemo(
      () => wifiConsole === null ? [] : (wifiConsole.stories || []).map((s) => {
        const local = s.uuid ? localStories.find((l) => l.uuid === s.uuid) : undefined
        return {
          ...(local || {}),
          title: s.title || s.dir,
          uuid: s.uuid || s.dir,
          category: local ? local.category : '',
          dir: s.dir,
          path: 'Stories/' + s.dir,
          version: s.version
        }
      }),
      [wifiConsole, localStories]
    ),
    onWifiDelete = useCallback(
      (stories) => ipcRenderer.send('wifi-console-delete', wifiConsole.host, stories.map((s) => 'Stories/' + s.dir)),
      [wifiConsole]
    ),
    onWifiTransfer = useCallback(
      () => addModal((key) => {
        const modal = <ModalElectronTaskVisualizer key={key}
                                                   taskName="stories-transfer-wifi"
                                                   taskCancellable={true}
                                                   dataSent={[wifiConsole.host, wifiConsole.token, selectedLocalStories]}
                                                   onClose={() => {
                                                     rmModal(modal)
                                                     setSelectedLocalStories([])
                                                     ipcRenderer.send('wifi-consoles-get')
                                                   }}/>
        return modal
      }),
      [wifiConsole, selectedLocalStories, setSelectedLocalStories, addModal, rmModal]
    ),
    onDelete = useCallback(
      (stories) => ipcRenderer.send('telmios-stories-delete', telmiOS, stories),
      [telmiOS]
    ),
    onTransfer = useCallback(
      () => {
        addModal((key) => {
          const modal = <ModalStoriesTransfer key={key}
                                              stories={selectedLocalStories}
                                              telmiOS={telmiOS}
                                              onClose={() => {
                                                rmModal(modal)
                                                setSelectedLocalStories([])
                                              }}/>
          return modal
        })
      },
      [telmiOS, setSelectedLocalStories, selectedLocalStories, addModal, rmModal]
    )

  if (wifiConsole !== null) {
    return <WifiConsolePane console={wifiConsole}
                            onTransfer={selectedLocalStories.length ? onWifiTransfer : undefined}>
      <StoriesTable id="stories-wifi"
                    className={styles.telmiOSTable}
                    stories={consoleStories}
                    onDelete={onWifiDelete}
                    setSelectedStories={setSelectedTelmiOSStories}
                    selectedStories={selectedTelmiOSStories}/>
    </WifiConsolePane>
  }

  return <TelmiOSLayout telmiOS={telmiOS}
                        onTransfer={selectedLocalStories.length ? onTransfer : undefined}>
    <StoriesTable id="stories-telmios"
                  className={styles.telmiOSTable}
                  stories={telmiOS.stories}
                  onDelete={onDelete}
                  setSelectedStories={setSelectedTelmiOSStories}
                  selectedStories={selectedTelmiOSStories}/>
  </TelmiOSLayout>
}

export default StoriesTelmiOSContent
