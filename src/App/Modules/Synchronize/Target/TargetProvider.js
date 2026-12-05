import {createContext, useContext, useEffect, useMemo, useState} from 'react'
import {useTelmiOS} from '../../../Components/TelmiOS/TelmiOSHooks.js'
import {useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'

const
  {ipcRenderer} = window.require('electron'),
  TargetContext = createContext(null),
  TARGET_KEY = 'synchronize-target'

const readStoredTarget = () => {
  try {
    return window.localStorage.getItem(TARGET_KEY)
  } catch (e) {
    return null
  }
}

// Where the right-hand pane of "Synchroniser" sends stories and music: the SD card ('sd') or a Wi-Fi console (its host).
function TargetProvider({children}) {
  const
    telmiOS = useTelmiOS(),
    [consoles, setConsoles] = useState(null),
    [chosen, setChosen] = useState(readStoredTarget)

  useElectronListener('wifi-consoles-data', (c) => setConsoles(c), [setConsoles])
  useEffect(() => {
    ipcRenderer.send('wifi-consoles-get')
    const timer = setInterval(() => ipcRenderer.send('wifi-consoles-get'), 10000)
    return () => clearInterval(timer)
  }, [])

  const value = useMemo(() => {
    const
      list = consoles || [],
      sdPresent = !!telmiOS.drive,
      chosenValid = chosen === 'sd' || list.some((c) => c.host === chosen),
      firstOnline = list.find((c) => c.online),
      // nothing chosen: the SD card when it is there, otherwise the first console online
      target = chosenValid ? chosen : (sdPresent || firstOnline === undefined ? 'sd' : firstOnline.host)
    return {
      target,
      consoles: list,
      sdPresent,
      console: target === 'sd' ? null : list.find((c) => c.host === target) || null,
      setTarget: (t) => {
        setChosen(t)
        try {
          window.localStorage.setItem(TARGET_KEY, t)
        } catch (e) {
          // not kept
        }
      }
    }
  }, [consoles, chosen, telmiOS.drive])

  return <TargetContext.Provider value={value}>{children}</TargetContext.Provider>
}

const useTarget = () => useContext(TargetContext)

export {TargetProvider, useTarget}
