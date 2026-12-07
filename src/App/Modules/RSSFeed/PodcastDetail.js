import {useCallback, useEffect, useMemo, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../Components/Modal/ModalHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import StoreSeasonPacks from '../Stores/Store/AudioList/StoreSeasonPacks.js'
import StoreAudioListContent from '../Stores/Store/AudioList/StoreAudioListContent.js'
import StoreAudioBuilderProvider from '../Stores/Store/AudioList/Provider/StoreAudioBuilderProvider.js'
import ModalDialogConfirm from '../../Components/Modal/Templates/ModalDialogs/ModalDialogConfirm.js'
import {useTelmiSyncParams} from '../../Components/TelmiSyncParams/TelmiSyncParamsHooks.js'
import {seasonPackLabels} from '../Stores/Store/AudioList/SeasonPackLabels.js'

import styles from './Podcasts.module.scss'

const {ipcRenderer} = window.require('electron')

// Page of a followed podcast: its season packs (on the computer and on each Wi-Fi console),
// and the hand-made pack builder as a secondary option.
function PodcastDetail({podcast, onBack}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    [storeData, setStoreData] = useState(null),
    [consoles, setConsoles] = useState([]),
    [custom, setCustom] = useState(false),
    [follows, setFollows] = useState([]),
    {params} = useTelmiSyncParams(),
    autoForAll = !!params && params.podcastsAutoDownload === true,
    autoOn = autoForAll || follows.includes(podcast.store.url),
    // texts of the packs built in the background, in the parent's language
    autoOptions = useMemo(() => ({question: getLocale('which-story'), labels: seasonPackLabels(getLocale)}), [getLocale]),
    store = podcast.store

  useElectronListener('season-packs-follows-data', (urls) => setFollows(urls || []), [setFollows])
  useElectronEmitter('season-packs-follows-get', [])

  const [loadError, setLoadError] = useState(null)
  useElectronListener('store-remote-data', (data, err) => {
    setStoreData(data)
    setLoadError(data === null && err ? err : null)
  }, [setStoreData])
  useElectronEmitter('store-remote-get', [store])
  useElectronListener('wifi-consoles-data', (c) => setConsoles(c.filter((x) => x.online)), [setConsoles])
  useEffect(() => ipcRenderer.send('wifi-consoles-get'), [])

  const onUnfollow = useCallback(
    () => addModal((key) => {
      const modal = <ModalDialogConfirm key={key}
                                        title={getLocale('podcast-unfollow')}
                                        message={getLocale('podcast-unfollow-confirm', podcast.title)}
                                        onConfirm={() => {
                                          ipcRenderer.send('podcast-unfollow', store.url)
                                          onBack()
                                        }}
                                        onClose={() => rmModal(modal)}/>
      return modal
    }),
    [addModal, rmModal, getLocale, podcast.title, store.url, onBack]
  )

  return <div className={styles.page}>
    <div className={styles.detailHeader}>
      <button className={styles.backButton} onClick={onBack}>‹ {getLocale('podcasts-mine')}</button>
      {podcast.cover && <img className={styles.detailImage} src={podcast.cover} alt=""/>}
      <div className={styles.detailText}>
        <h2 className={styles.sectionTitle}>{podcast.title}</h2>
        <p className={styles.detailDescription}>{podcast.description}</p>
        <p className={styles.muted}>{getLocale('podcast-episodes', podcast.episodes)}</p>
      </div>
      <div className={styles.detailActions}>
        <button className={autoOn ? styles.primaryButton : styles.secondaryButton}
                title={getLocale(autoForAll ? 'season-packs-follow-general' : 'season-packs-follow-help')}
                disabled={autoForAll}
                onClick={() => ipcRenderer.send('season-packs-follow', store.url, !autoOn, autoOptions)}>
          {autoOn ? '✓ ' : ''}{getLocale('season-packs-follow')}
        </button>
        <button className={styles.secondaryButton} onClick={() => setCustom((v) => !v)}>
          {getLocale(custom ? 'podcast-season-packs' : 'podcast-custom-pack')}
        </button>
        <button className={styles.secondaryButton} onClick={onUnfollow}>{getLocale('podcast-unfollow')}</button>
      </div>
    </div>
    <div className={[styles.section, styles.sectionGrow].join(' ')}>
      {storeData === null && loadError === null && <p className={styles.muted}>{getLocale('wifi-settings-loading')}</p>}
      {loadError !== null && <div>
        <p>{getLocale('store-unreachable')}</p>
        <p className={styles.muted}>{getLocale(loadError)}</p>
        <button className={styles.secondaryButton} onClick={() => {
          setLoadError(null)
          ipcRenderer.send('store-remote-get', store)
        }}>{getLocale('retry')}</button>
      </div>}
      {
        storeData !== null && storeData.audioList && (custom
          ? <StoreAudioBuilderProvider><StoreAudioListContent store={store} storeData={storeData}/></StoreAudioBuilderProvider>
          : <StoreSeasonPacks store={store} storeData={storeData} consoles={consoles} large={true} showFollow={false}/>)
      }
    </div>
  </div>
}

export default PodcastDetail
