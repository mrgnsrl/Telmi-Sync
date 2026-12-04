import {useCallback, useMemo, useState} from 'react'
import {useLocale} from '../../../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../../../Components/Modal/ModalHooks.js'
import {useLocalStories} from '../../../../Components/LocalStories/LocalStoriesHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../../Components/Electron/Hooks/UseElectronEvent.js'
import ButtonIconTextDownload from '../../../../Components/Buttons/IconsTexts/ButtonIconTextDownload.js'
import ModalElectronTaskVisualizer from '../../../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'

import styles from './StoreAudioList.module.scss'

// "One pack per season" for podcast RSS stores: builds the missing packs and rebuilds those with new episodes.
function StoreSeasonPacks({store, storeData}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    localStories = useLocalStories(),
    [plan, setPlan] = useState(null),
    localUuids = useMemo(() => localStories.map((s) => s.uuid).filter((u) => typeof u === 'string'), [localStories]),
    options = useMemo(
      () => ({
        question: getLocale('which-story'),
        labels: {
          season: getLocale('season-packs-season'),
          extra: getLocale('season-packs-extra'),
          quarter: getLocale('season-packs-quarter'),
          undated: getLocale('season-packs-undated'),
          quarterSpoken: getLocale('season-packs-quarter-spoken'),
          months: getLocale('season-packs-months').split(',')
        }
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

  const
    toCreate = plan === null ? 0 : plan.filter((p) => p.status === 'new').length,
    toUpdate = plan === null ? 0 : plan.filter((p) => p.status === 'update').length,

    // keys: only these packs (one season); undefined: every pack to create or update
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

  if (plan === null || !plan.length) {
    return null
  }

  return <div className={styles.seasonPacksContainer}>
    <ul className={styles.seasonPacksList}>
      {
        plan.map((p) => <li key={p.key} className={styles.seasonPacksRow}>
          <span className={styles.seasonPacksName}>
            {
              p.title.startsWith(storeData.store.title + ' - ')
                ? p.title.substring(storeData.store.title.length + 3)
                : (p.season === null ? getLocale('season-packs-all') : p.title)
            }
            <span className={styles.seasonPacksCount}>{getLocale('season-packs-episodes', p.count)}</span>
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
