import {useCallback, useState} from 'react'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import StoreAudioListContent from './AudioList/StoreAudioListContent.js'
import StorePacksListContent from './PacksList/StorePacksListContent.js'

const {ipcRenderer} = window.require('electron')

function StoreContent({store}) {
  const
    {getLocale} = useLocale(),
    [storeData, setStoreData] = useState(null),
    [error, setError] = useState(null),
    retry = useCallback(() => {
      setError(null)
      ipcRenderer.send('store-remote-get', store)
    }, [store])

  useElectronListener('store-remote-data', (response, err) => {
    setStoreData(response)
    setError(response === null && err ? err : null)
  }, [])
  useElectronEmitter('store-remote-get', [store])

  if (error !== null) {
    // store unreachable (no internet, server down): said, with a way to try again
    return <div style={{padding: '2rem', textAlign: 'center'}}>
      <p>{getLocale('store-unreachable')}</p>
      <p style={{opacity: 0.7, fontSize: '0.9em'}}>{getLocale(error)}</p>
      <button onClick={retry}>{getLocale('retry')}</button>
    </div>
  }

  return storeData !== null && storeData.audioList ?
    <StoreAudioListContent store={store} storeData={storeData}/> :
    <StorePacksListContent store={store} storeData={storeData}/>
}

export default StoreContent
