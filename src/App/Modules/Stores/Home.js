import TopBar from '../../Layout/TopBar/TopBar.js'
import AppContainer from '../../Layout/Container/AppContainer.js'
import Tabs from '../../Components/Tabs/Tabs.js'
import TabPlus from './Add/TabPlus.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import {useState} from 'react'
import TabStore from './Store/TabStore.js'
import StoreContent from './Store/StoreContent.js'

import StoreAudioBuilderProvider from './Store/AudioList/Provider/StoreAudioBuilderProvider.js'

import styles from './Stores.module.scss'

// same rule as public/MainEvents/Helpers/PodcastSources.js
const isPodcastStore = (store) => store.podcast === true ||
  (store.podcast === undefined && store.deletable === true && !/\.json(\?|$)/i.test(store.url || ''))

const plusTab = {tab: TabPlus, content: null}

function StoresHome() {
  const [tabs, setTabs] = useState([])

  useElectronEmitter('stores-get', [])

  useElectronListener(
    'stores-data',
    (stores) => setTabs([
      // podcasts live in the Podcasts tab (Mes podcasts), only story stores stay here
      ...stores.filter((store) => !isPodcastStore(store)).map(
        (store) => ({
          tab: (props) => <TabStore {...props} store={store}/>,
          content: () => <StoreContent store={store}/>
        })
      ),
      plusTab
    ]),
    [setTabs]
  )

  return <>
    <TopBar currentModule="Stores"/>
    <StoreAudioBuilderProvider>
      <AppContainer>
        <Tabs className={styles.tabs} tabs={tabs}/>
      </AppContainer>
    </StoreAudioBuilderProvider>
  </>
}

export default StoresHome
