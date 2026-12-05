import {useCallback, useMemo, useRef, useState} from 'react'
import {useLocale} from '../../../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../../../Components/Modal/ModalHooks.js'
import {useLocalStories} from '../../../../Components/LocalStories/LocalStoriesHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../../Components/Electron/Hooks/UseElectronEvent.js'
import ButtonIconTextDownload from '../../../../Components/Buttons/IconsTexts/ButtonIconTextDownload.js'
import ModalElectronTaskVisualizer from '../../../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'

import styles from './StoreAudioList.module.scss'
import {seasonPackLabels} from './SeasonPackLabels.js'
import {useTelmiSyncParams} from '../../../../Components/TelmiSyncParams/TelmiSyncParamsHooks.js'
import ModalSeasonPackContent from './ModalSeasonPackContent.js'

const {ipcRenderer} = window.require('electron')

// "One pack per season" for podcast RSS stores: builds the missing packs and rebuilds those with new episodes.
// consoles (optional): online Wi-Fi consoles, to show and send each pack per console
function StoreSeasonPacks({store, storeData, consoles = [], large = false, showFollow = true}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    localStories = useLocalStories(),
    [plan, setPlan] = useState(null),
    onBuildRef = useRef(null),
    [follows, setFollows] = useState([]),
    {params} = useTelmiSyncParams(),
    autoForAll = params !== null && params !== undefined && params.podcastsAutoDownload === true,
    localUuids = useMemo(() => localStories.map((s) => s.uuid).filter((u) => typeof u === 'string'), [localStories]),
    options = useMemo(
      () => ({
        question: getLocale('which-story'),
        labels: seasonPackLabels(getLocale)
      }),
      [getLocale]
    ),
    payload = useMemo(
      () => [store.url, storeData.store, storeData.data, localUuids, options],
      [store.url, storeData, localUuids, options]
    )

  useElectronListener(
    'season-packs-plan-data',
    (storeUrl, p) => storeUrl === store.url && setPlan(p),
    [store.url, setPlan]
  )
  useElectronEmitter('season-packs-plan-get', payload)
  useElectronListener('season-packs-follows-data', (urls) => setFollows(urls || []), [setFollows])
  useElectronEmitter('season-packs-follows-get', [])
  // a pack built in the background: refresh the plan
  useElectronListener('season-packs-auto-built', () => ipcRenderer.send('season-packs-plan-get', ...payload), [payload])

  const
    packName = (p) => p.title.startsWith(storeData.store.title + ' - ')
      ? p.title.substring(storeData.store.title.length + 3)
      : (p.season === null ? getLocale('season-packs-all') : p.title),
    toCreate = plan === null ? 0 : plan.filter((p) => p.status === 'new').length,
    toUpdate = plan === null ? 0 : plan.filter((p) => p.status === 'update').length,

    // keys: only these packs (one season); undefined: every pack to create or update
    onSendToConsole = useCallback(
      (c, uuid) => {
        const story = localStories.find((s) => s.uuid === uuid)
        if (story === undefined) {
          return
        }
        addModal((key) => {
          const modal = <ModalElectronTaskVisualizer key={key}
                                                     taskName="stories-transfer-wifi"
                                                     taskCancellable={true}
                                                     dataSent={[c.host, c.token, [story]]}
                                                     onClose={() => {
                                                       rmModal(modal)
                                                       ipcRenderer.send('wifi-consoles-get')
                                                     }}/>
          return modal
        })
      },
      [localStories, addModal, rmModal]
    ),

    onPreview = useCallback(
      (p, name) => addModal((key) => {
        const modal = <ModalSeasonPackContent key={key}
                                              pack={p}
                                              name={name}
                                              onBuild={p.status === 'uptodate' ? null : () => {
                                                rmModal(modal)
                                                onBuildRef.current([p.key])
                                              }}
                                              onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onBuild = useCallback(
      (keys) => addModal((key) => {
        const
          [storeUrl, storeInfo, episodes, uuids, opts] = payload,
          modal = <ModalElectronTaskVisualizer key={key}
                                               taskName="season-packs-build"
                                               taskCancellable={true}
                                               dataSent={[storeUrl, storeInfo, episodes, uuids, keys === undefined ? opts : {...opts, keys}]}
                                               onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal, payload]
    )

  onBuildRef.current = onBuild

  if (plan === null || !plan.length) {
    return null
  }

  return <div className={[styles.seasonPacksContainer, large ? styles.seasonPacksLarge : ''].join(' ')}>
    <ul className={styles.seasonPacksList}>
      {
        plan.map((p) => <li key={p.key} className={styles.seasonPacksRow}>
          <span className={styles.seasonPacksName}>
            <button className={styles.seasonPacksPreview}
                    title={getLocale('season-packs-preview')}
                    onClick={() => onPreview(p, packName(p))}>
              {packName(p)}
            </button>
            <span className={styles.seasonPacksCount}>{getLocale('season-packs-episodes', p.count)}</span>
            {
              p.uuid && consoles.length > 0 && <span className={styles.seasonPacksConsoles}>
                {
                  consoles.map((c) => {
                    const onConsole = (c.stories || []).find((s) => s.uuid === p.uuid)
                    const state = onConsole === undefined ? 'missing' : ((onConsole.version || 0) < (p.version || 0) ? 'outdated' : 'ok')
                    return <button key={c.host}
                                   className={styles['seasonPacksConsole_' + state]}
                                   title={getLocale('season-packs-console-' + state)}
                                   disabled={state === 'ok'}
                                   onClick={() => onSendToConsole(c, p.uuid)}>
                      {state === 'ok' ? '✓' : (state === 'outdated' ? '↻' : '+')} {c.name || c.host}
                    </button>
                  })
                }
              </span>
            }
          </span>
          {
            p.status === 'uptodate'
              ? <span className={styles.seasonPacksUpToDate}
                      title={getLocale('season-packs-status-uptodate-help')}>✓ {getLocale('season-packs-status-uptodate')}</span>
              : <button className={p.status === 'update' ? styles.seasonPacksButtonUpdate : styles.seasonPacksButton}
                        onClick={() => onBuild([p.key])}>
                {p.status === 'update' ? getLocale('season-packs-status-update', p.newCount) : getLocale('season-packs-status-new')}
              </button>
          }
        </li>)
      }
    </ul>
    {showFollow && <button className={autoForAll || follows.includes(store.url) ? styles.seasonPacksFollowOn : styles.seasonPacksFollow}
            title={getLocale(autoForAll ? 'season-packs-follow-general' : 'season-packs-follow-help')}
            disabled={autoForAll}
            onClick={() => ipcRenderer.send('season-packs-follow', store.url, !follows.includes(store.url), options)}>
      {autoForAll || follows.includes(store.url) ? '✓ ' : ''}{getLocale('season-packs-follow')}
      {autoForAll && <span className={styles.seasonPacksFollowNote}> · {getLocale('season-packs-follow-general-short')}</span>}
    </button>}
    {
      toCreate + toUpdate > 0
        ? <ButtonIconTextDownload text={getLocale(toUpdate ? 'season-packs-update' : 'season-packs-create', toCreate + toUpdate)}
                                  onClick={() => onBuild()}
                                  rounded={true}/>
        : <p className={styles.seasonPacksSummary}>{getLocale('season-packs-up-to-date', plan.length)}</p>
    }
  </div>
}

export default StoreSeasonPacks
