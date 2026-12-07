import {useCallback, useMemo, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import {useModal} from '../../Components/Modal/ModalHooks.js'
import ModalRSSFeedInfo from './ModalRSSFeedInfo.js'
import PodcastCard from './PodcastCard.js'

import styles from './RSSFeed.module.scss'
import podcastStyles from './Podcasts.module.scss'

// Parents' filter (kept between sessions): podcasts with ads hidden, podcasts for older children hidden.
const
  FILTER_KEY = 'rssfeed-safety-filter',
  readFilter = () => {
    try {
      const f = JSON.parse(window.localStorage.getItem(FILTER_KEY))
      return {noAds: f.noAds === true, maxAge: Number.isInteger(f.maxAge) ? f.maxAge : 0, sort: f.sort || 'rating'}
    } catch (e) {
      return {noAds: false, maxAge: 0, sort: 'rating'}
    }
  },
  saveFilter = (f) => {
    try {
      window.localStorage.setItem(FILTER_KEY, JSON.stringify(f))
    } catch (e) {
      // not kept
    }
  },
  normalize = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''),
  // best rated first (rating weighted by the number of reviews), then the others
  score = (f) => f.averageRating === null || f.averageRating === undefined ? -1 : f.averageRating * Math.min(1, 0.6 + (f.reviewsCount || 0) / 10),
  SORTS = {
    rating: (a, b) => score(b) - score(a) || (b.reviewsCount || 0) - (a.reviewsCount || 0),
    age: (a, b) => (a.recommendedAge ?? 99) - (b.recommendedAge ?? 99) || score(b) - score(a),
    title: (a, b) => a.title.localeCompare(b.title)
  }

// The Telmi selection (podcasts.telmi.fr), shown as cards like Apple Podcasts: filters, search, sort, follow.
function RSSFeedList({isFollowed = () => false, onFollow}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    [rssFeeds, setRssFeeds] = useState(null),
    [query, setQuery] = useState(''),
    [filter, setFilterState] = useState(readFilter),
    setFilter = useCallback((f) => {
      setFilterState(f)
      saveFilter(f)
    }, [setFilterState]),
    visibleFeeds = useMemo(() => {
      const q = normalize(query)
      return (rssFeeds || [])
        .filter((f) => !(filter.noAds && f.ads) && !(filter.maxAge > 0 && f.recommendedAge !== null && f.recommendedAge > filter.maxAge))
        .filter((f) => q === '' || normalize(f.title + ' ' + f.category + ' ' + (f.contentCategory || '') + ' ' + (f.description || '')).includes(q))
        .sort(SORTS[filter.sort] || SORTS.rating)
    }, [rssFeeds, filter, query]),
    onSelect = useCallback((rssFeed) => addModal((key) => {
      const modal = <ModalRSSFeedInfo key={key} rssFeed={rssFeed} onClose={() => rmModal(modal)}/>
      return modal
    }), [addModal, rmModal]),
    subtitleOf = (f) => [
      f.recommendedAge !== null && f.recommendedAge !== undefined ? getLocale('rssfeed-filter-age-n', f.recommendedAge) + '+' : null,
      f.averageRating !== null && f.averageRating !== undefined ? '★ ' + f.averageRating + ' (' + f.reviewsCount + ')' : null,
      f.ads ? '📢 ' + getLocale('advertising-short') : null,
      f.contentCategory || f.category
    ].filter(Boolean).join(' · ')

  useElectronListener('store-rssfeed-data', (data) => setRssFeeds(Object.values(data || {}).flat()), [])
  useElectronEmitter('store-rssfeed-get', [])

  return <div className={styles.listWrapper}>
    <div className={styles.safetyFilter}>
      <input className={podcastStyles.search}
             type="search"
             placeholder={getLocale('podcasts-search-placeholder')}
             value={query}
             onChange={(e) => setQuery(e.target.value)}/>
      <div className={styles.filterGroup}>
        <span className={styles.filterLabel}>{getLocale('rssfeed-sort')}</span>
        {
          [['rating', 'rssfeed-sort-rating'], ['age', 'rssfeed-sort-age'], ['title', 'rssfeed-sort-title']].map(([k, label]) =>
            <button key={k}
                    className={filter.sort === k ? styles.chipSelected : styles.chip}
                    onClick={() => setFilter({...filter, sort: k})}>{getLocale(label)}</button>)
        }
      </div>
      <div className={styles.filterGroup}>
        <button className={filter.noAds ? styles.chipSelected : styles.chip}
                onClick={() => setFilter({...filter, noAds: !filter.noAds})}>
          {filter.noAds ? '✓ ' : ''}{getLocale('rssfeed-filter-no-ads')}
        </button>
      </div>
      <div className={styles.filterGroup}>
        <span className={styles.filterLabel}>{getLocale('rssfeed-filter-age')}</span>
        {
          [0, 3, 4, 5, 6, 7, 8, 10].map((a) => <button key={a}
                                                        className={filter.maxAge === a ? styles.chipSelected : styles.chip}
                                                        onClick={() => setFilter({...filter, maxAge: a})}>
            {a === 0 ? getLocale('rssfeed-filter-age-all') : getLocale('rssfeed-filter-age-n', a)}
          </button>)
        }
      </div>
      {rssFeeds !== null && <span className={styles.safetyFilterCount}>{getLocale('podcasts-count', visibleFeeds.length)}</span>}
      <a className={styles.safetyFilterCount} href="https://podcasts.telmi.fr/" target="_blank" rel="noreferrer">{getLocale('rssfeed-rate-link')}</a>
    </div>
    <div className={styles.gridScroll}>
      {rssFeeds === null && <p className={podcastStyles.muted}>{getLocale('wifi-settings-loading')}</p>}
      <div className={podcastStyles.grid}>
        {
          visibleFeeds.map((f) => <PodcastCard key={f.rssFeed}
                                               title={f.title}
                                               subtitle={subtitleOf(f)}
                                               image={f.image}
                                               followed={isFollowed(f.rssFeed, f.title)}
                                               onClick={() => onSelect(f)}
                                               onFollow={onFollow ? () => onFollow(f) : undefined}/>)
        }
      </div>
    </div>
  </div>
}

export default RSSFeedList
