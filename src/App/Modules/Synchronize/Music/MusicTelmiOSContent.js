import {useCallback, useMemo, useState} from 'react'
import {useTelmiOS} from '../../../Components/TelmiOS/TelmiOSHooks.js'
import {useModal} from '../../../Components/Modal/ModalHooks.js'

import TelmiOSLayout from '../TelmiOS/TelmiOSLayout.js'
import MusicTable from './MusicTable.js'
import ModalMusicTransfer from './ModalMusicTransfer.js'
import WifiConsolePane from '../Target/WifiConsolePane.js'
import ModalElectronTaskVisualizer from '../../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'
import {useTarget} from '../Target/TargetProvider.js'

import styles from '../Synchronize.module.scss'

const {ipcRenderer} = window.require('electron')

function MusicTelmiOSContent({selectedLocalMusics, setSelectedLocalMusics}) {
  const
    {addModal, rmModal} = useModal(),
    telmiOS = useTelmiOS(),
    [selectedTelmiOSMusics, setSelectedTelmiOSMusics] = useState([]),
    {console: wifiConsole} = useTarget(),
    // tracks of the Wi-Fi console: Artist_Album_Track_Title.mp3
    consoleMusics = useMemo(
      () => wifiConsole === null ? [] : (wifiConsole.music || [])
        .filter((f) => f.toLowerCase().endsWith('.mp3'))
        .map((f) => {
          const id = f.slice(0, -4), [artist, album, track, ...title] = id.split('_')
          return {id, artist: artist || '', album: album || '', track: parseInt(track, 10) || 0, title: title.join('_') || id}
        }),
      [wifiConsole]
    ),
    onWifiDelete = useCallback(
      (ids) => ipcRenderer.send('wifi-console-delete', wifiConsole.host, ids.flatMap((id) => [
        'Music/' + id + '.mp3',
        ...((wifiConsole.music || []).includes(id + '.png') ? ['Music/' + id + '.png'] : [])
      ])),
      [wifiConsole]
    ),
    onWifiTransfer = useCallback(
      () => addModal((key) => {
        const modal = <ModalElectronTaskVisualizer key={key}
                                                   taskName="music-transfer-wifi"
                                                   taskCancellable={true}
                                                   dataSent={[wifiConsole.host, wifiConsole.token, selectedLocalMusics]}
                                                   onClose={() => {
                                                     rmModal(modal)
                                                     setSelectedLocalMusics([])
                                                     ipcRenderer.send('wifi-consoles-get')
                                                   }}/>
        return modal
      }),
      [wifiConsole, selectedLocalMusics, setSelectedLocalMusics, addModal, rmModal]
    ),
    onDelete = useCallback(
      (musicsIds) => ipcRenderer.send('telmios-musics-delete', telmiOS, musicsIds),
      [telmiOS]
    ),
    onTransfer = useCallback(
      () => {
        addModal((key) => {
          const modal = <ModalMusicTransfer key={key}
                                            musics={selectedLocalMusics}
                                            telmiOS={telmiOS}
                                            onClose={() => {
                                              rmModal(modal)
                                              setSelectedLocalMusics([])
                                            }}/>
          return modal
        })
      },
      [telmiOS, selectedLocalMusics, setSelectedLocalMusics, addModal, rmModal]
    )

  if (wifiConsole !== null) {
    return <WifiConsolePane console={wifiConsole}
                            onTransfer={selectedLocalMusics.length ? onWifiTransfer : undefined}>
      <MusicTable id="music-wifi"
                  className={styles.telmiOSTable}
                  musics={consoleMusics}
                  onDelete={onWifiDelete}
                  selectedMusics={selectedTelmiOSMusics}
                  setSelectedMusics={setSelectedTelmiOSMusics}/>
    </WifiConsolePane>
  }

  return <TelmiOSLayout telmiOS={telmiOS}
                        onTransfer={selectedLocalMusics.length ? onTransfer : undefined}>
    <MusicTable id="music-telmios"
                className={styles.telmiOSTable}
                musics={telmiOS.music}
                onDelete={onDelete}
                selectedMusics={selectedTelmiOSMusics}
                setSelectedMusics={setSelectedTelmiOSMusics}/>
  </TelmiOSLayout>
}

export default MusicTelmiOSContent
