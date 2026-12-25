import {useCallback, useEffect, useMemo, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import {useLocalStories} from '../../Components/LocalStories/LocalStoriesHooks.js'
import RSSFeedList from './List.js'
import {makeFollowMatcher} from './FollowMatch.js'
import PodcastCard from './PodcastCard.js'

import styles from './Podcasts.module.scss'
import {seasonPackLabels} from '../Stores/Store/AudioList/SeasonPackLabels.js'

const {ipcRenderer} = window.require('electron')

// tab kept when coming back from the page of a podcast
let lastTab = null

function PodcastsLibrary({onOpen}) {
  const
    {getLocale} = useLocale(),
    localStories = useLocalStories(),
    [followed, setFollowed] = useState(null),
    [discover, setDiscover] = useState('telmi'),
    [tab, setTabState] = useState(lastTab),
    setTab = useCallback((t) => {
      lastTab = t
      setTabState(t)
    }, [setTabState]),
    [top, setTop] = useState(null),
    [search, setSearch] = useState(''),
    [results, setResults] = useState(null),
    [error, setError] = useState(null),
    [updateAsked, setUpdateAsked] = useState(false),
    labels = useMemo(
      () => seasonPackLabels(getLocale),
      [getLocale]
    ),
    isFollowed = useMemo(() => makeFollowMatcher(followed), [followed]),
    refresh = useCallback(() => ipcRenderer.send('podcasts-followed-get', labels), [labels])

  useElectronListener('podcasts-followed-data', (p) => setFollowed(p), [setFollowed])
  useElectronListener('podcast-follow-done', () => refresh(), [refresh])
  useElectronListener('podcasts-apple-top-data', (list, e) => {
    setTop(list)
    setError(e)
  }, [setTop, setError])
  useElectronListener('podcasts-apple-search-data', (query, list, e) => {
    setResults(list)
    setError(e)
  }, [setResults, setError])

  // local packs changed (a season pack was built): states may have changed
  useEffect(() => refresh(), [refresh, localStories])

  useEffect(
    () => {
      if (discover === 'apple' && top === null) {
        ipcRenderer.send('podcasts-apple-top-get')
      }
    },
    [discover, top]
  )

  useEffect(
    () => {
      if (discover !== 'search') {
        return
      }
      const timer = setTimeout(() => ipcRenderer.send('podcasts-apple-search', search), 400)
      return () => clearTimeout(timer)
    },
    [discover, search]
  )

  const
    onFollow = useCallback((p) => ipcRenderer.send('podcast-follow', {name: p.title, url: p.rssFeed}), []),
    discoverList = discover === 'apple' ? top : results

  // first visit: my podcasts when there are some, otherwise discovery
  const currentTab = tab !== null ? tab : (followed !== null && !followed.length ? 'discover' : 'mine')

  return <div className={styles.page}>
    <div className={styles.tabs}>
      <button className={currentTab === 'mine' ? styles.tabSelected : styles.tab} onClick={() => setTab('mine')}>
        {getLocale('podcasts-mine')}{followed !== null && followed.length > 0 ? ' (' + followed.length + ')' : ''}
      </button>
      <button className={currentTab === 'discover' ? styles.tabSelected : styles.tab} onClick={() => setTab('discover')}>
        {getLocale('podcasts-discover')}
      </button>
    </div>

    {currentTab === 'mine' && <section className={styles.section}>
      {followed === null && <p className={styles.muted}>{getLocale('wifi-settings-loading')}</p>}
      {followed !== null && !followed.length && <p className={styles.muted}>{getLocale('podcasts-mine-empty')}</p>}
      {
        followed !== null && followed.length > 0 && <div className={styles.updateBar}>
          <button className={styles.updateButton}
                  disabled={updateAsked}
                  title={getLocale('podcasts-update-now-help')}
                  onClick={() => {
                    setUpdateAsked(true)
                    ipcRenderer.send('podcasts-update-now')
                    setTimeout(() => setUpdateAsked(false), 30000)
                  }}>
            <span className={styles.updateIcon}>{'\uf021'}</span>{getLocale('podcasts-update-now')}
          </button>
          <span className={styles.muted}>{getLocale(updateAsked ? 'podcasts-update-now-started' : 'podcasts-update-now-help')}</span>
        </div>
      }
      <div className={styles.grid}>
        {
          (followed || []).map((p) => <PodcastCard key={p.store.url}
                                                   title={p.title}
                                                   image={p.cover}
                                                   badge={p}
                                                   onClick={() => onOpen(p)}/>)
        }
      </div>
      {
        followed !== null && !followed.length &&
        <button className={styles.tabLink} onClick={() => setTab('discover')}>{getLocale('podcasts-discover')} ›</button>
      }
    </section>}

    {currentTab === 'discover' && <section className={[styles.section, styles.sectionFill].join(' ')}>
      <div className={styles.discoverHeader}>
        <div className={styles.segmented}>
          {
            [['telmi', 'podcasts-source-telmi'], ['apple', 'podcasts-source-apple'], ['search', 'podcasts-source-search']].map(([k, label]) =>
              <button key={k}
                      className={discover === k ? styles.segmentSelected : styles.segment}
                      onClick={() => setDiscover(k)}>{getLocale(label)}</button>)
          }
        </div>
        {
          discover === 'search' && <input className={styles.search}
                                          type="search"
                                          autoFocus={true}
                                          placeholder={getLocale('podcasts-search-placeholder')}
                                          value={search}
                                          onChange={(e) => setSearch(e.target.value)}/>
        }
      </div>
      {discover !== 'telmi' && <p className={styles.muted}>{getLocale(discover === 'apple' ? 'podcasts-apple-help' : 'podcasts-search-help')}</p>}
      {discover === 'apple' && top !== null && top.length > 0 && <p className={styles.muted}>{getLocale('podcasts-apple-count', top.length)}</p>}
      {error && <p className={styles.error}>{getLocale(error)}</p>}
      {
        discover === 'telmi'
          ? <RSSFeedList isFollowed={isFollowed} onFollow={onFollow}/>
          : <div className={styles.gridScroll}><div className={styles.grid}>
            {discover === 'apple' && top === null && <p className={styles.muted}>{getLocale('wifi-settings-loading')}</p>}
            {
              (discoverList || []).map((p) => <PodcastCard key={p.rssFeed}
                                                           title={p.title}
                                                           subtitle={p.author}
                                                           image={p.image}
                                                           followed={isFollowed(p.rssFeed, p.title)}
                                                           onFollow={() => onFollow(p)}/>)
            }
          </div></div>
      }
    </section>}
  </div>
}

export default PodcastsLibrary
