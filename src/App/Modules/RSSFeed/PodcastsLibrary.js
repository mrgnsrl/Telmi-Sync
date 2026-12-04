import {useCallback, useEffect, useMemo, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import {useLocalStories} from '../../Components/LocalStories/LocalStoriesHooks.js'
import RSSFeedList from './List.js'
import PodcastCard from './PodcastCard.js'

import styles from './Podcasts.module.scss'

const {ipcRenderer} = window.require('electron')

function PodcastsLibrary({onOpen}) {
  const
    {getLocale} = useLocale(),
    localStories = useLocalStories(),
    [followed, setFollowed] = useState(null),
    [discover, setDiscover] = useState('telmi'),
    [top, setTop] = useState(null),
    [search, setSearch] = useState(''),
    [results, setResults] = useState(null),
    [error, setError] = useState(null),
    labels = useMemo(
      () => ({season: getLocale('season-packs-season'), extra: getLocale('season-packs-extra'), quarter: getLocale('season-packs-quarter'), undated: getLocale('season-packs-undated')}),
      [getLocale]
    ),
    followedUrls = useMemo(() => (followed || []).map((p) => p.store.url), [followed]),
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

  return <div className={styles.page}>
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>{getLocale('podcasts-mine')}</h2>
      {followed === null && <p className={styles.muted}>{getLocale('wifi-settings-loading')}</p>}
      {followed !== null && !followed.length && <p className={styles.muted}>{getLocale('podcasts-mine-empty')}</p>}
      <div className={styles.grid}>
        {
          (followed || []).map((p) => <PodcastCard key={p.store.url}
                                                   title={p.title}
                                                   image={p.cover}
                                                   badge={p}
                                                   onClick={() => onOpen(p)}/>)
        }
      </div>
    </section>

    <section className={[styles.section, styles.sectionGrow].join(' ')}>
      <div className={styles.discoverHeader}>
        <h2 className={styles.sectionTitle}>{getLocale('podcasts-discover')}</h2>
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
      {error && <p className={styles.error}>{getLocale(error)}</p>}
      {
        discover === 'telmi'
          ? <RSSFeedList/>
          : <div className={styles.grid}>
            {discover === 'apple' && top === null && <p className={styles.muted}>{getLocale('wifi-settings-loading')}</p>}
            {
              (discoverList || []).map((p) => <PodcastCard key={p.rssFeed}
                                                           title={p.title}
                                                           subtitle={p.author}
                                                           image={p.image}
                                                           followed={followedUrls.includes(p.rssFeed)}
                                                           onFollow={() => onFollow(p)}/>)
            }
          </div>
      }
    </section>
  </div>
}

export default PodcastsLibrary
