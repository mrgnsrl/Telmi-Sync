import {useCallback, useEffect, useRef, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../Components/Modal/ModalHooks.js'
import {useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import TopBar from '../../Layout/TopBar/TopBar.js'
import AppContainer from '../../Layout/Container/AppContainer.js'
import ModalElectronTaskVisualizer from '../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'
import ModalFreeMusicAlbum from './ModalFreeMusicAlbum.js'
import FreeMusicCard from './FreeMusicCard.js'

import styles from './FreeMusic.module.scss'

const
  {ipcRenderer} = window.require('electron'),
  SOURCES = [
    ['archive', 'free-music-source-archive', [['comptines', 'free-music-theme-comptines'], ['berceuses', 'free-music-theme-berceuses'], ['chansons', 'free-music-theme-chansons']]],
    ['jamendo', 'free-music-source-jamendo', [['comptines', 'free-music-theme-comptines'], ['berceuses', 'free-music-theme-berceuses'], ['chansons', 'free-music-theme-chansons']]],
    ['classical', 'free-music-source-classical', [['piano', 'free-music-theme-piano'], ['mozart', 'Mozart'], ['bach', 'Bach'], ['chopin', 'Chopin'], ['debussy', 'Debussy'], ['vivaldi', 'Vivaldi'], ['beethoven', 'Beethoven']]],
    ['librivox', 'free-music-source-librivox', []]
  ]

// Free / libre music for the console (and LibriVox tales as story packs).
function FreeMusic() {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    [source, setSource] = useState('archive'),
    [theme, setTheme] = useState('comptines'),
    [query, setQuery] = useState(''),
    [french, setFrench] = useState(true),
    [results, setResults] = useState(null),
    [error, setError] = useState(null),
    [playing, setPlaying] = useState(null),
    [followed, setFollowed] = useState([]),
    audioRef = useRef(null),
    requestKey = useRef(''),
    themes = SOURCES.find(([k]) => k === source)[2],

    play = useCallback((item) => {
      const audio = audioRef.current
      if (audio === null) {
        return
      }
      if (playing === item.id) {
        audio.pause()
        return setPlaying(null)
      }
      audio.src = item.audio
      audio.play().catch(() => setPlaying(null))
      setPlaying(item.id)
    }, [playing, setPlaying]),

    add = useCallback((tracks) => addModal((key) => {
      const modal = <ModalElectronTaskVisualizer key={key}
                                                 taskName="free-music-download"
                                                 dataSent={[tracks]}
                                                 onClose={() => rmModal(modal)}/>
      return modal
    }), [addModal, rmModal]),

    openAlbum = useCallback((album) => addModal((key) => {
      const modal = <ModalFreeMusicAlbum key={key}
                                         album={album}
                                         onAdd={add}
                                         onClose={() => rmModal(modal)}/>
      return modal
    }), [addModal, rmModal, add]),

    follow = useCallback((book) => {
      ipcRenderer.send('podcast-follow', {name: book.title, url: book.rss})
      setFollowed((f) => [...f, book.rss])
    }, [setFollowed])

  useElectronListener('free-music-results', (key, items, err) => {
    if (key === requestKey.current) {
      setResults(items)
      setError(err)
    }
  }, [setResults, setError])

  // a new search when the source, the theme or the text changes (the text after a short pause)
  useEffect(() => {
    const timer = setTimeout(() => {
      const key = [source, theme, query, french].join('|')
      requestKey.current = key
      setResults(null)
      setError(null)
      ipcRenderer.send('free-music-search', key, source, theme, query, french)
    }, query ? 500 : 0)
    return () => clearTimeout(timer)
  }, [source, theme, query, french])

  useEffect(() => () => audioRef.current && audioRef.current.pause(), [])

  return <>
    <TopBar currentModule="FreeMusic"/>
    <AppContainer>
      <div className={styles.page}>
        <div className={styles.header}>
          <div className={styles.segmented}>
            {
              SOURCES.map(([k, label, t]) => <button key={k}
                                                     className={source === k ? styles.segmentSelected : styles.segment}
                                                     onClick={() => {
                                                       setSource(k)
                                                       setTheme(t.length ? t[0][0] : '')
                                                     }}>{getLocale(label)}</button>)
            }
          </div>
          <input className={styles.search}
                 type="search"
                 placeholder={getLocale('podcasts-search-placeholder')}
                 value={query}
                 onChange={(e) => setQuery(e.target.value)}/>
        </div>
        <div className={styles.chips}>
          {
            themes.map(([k, label]) => <button key={k}
                                               className={theme === k ? styles.chipSelected : styles.chip}
                                               onClick={() => setTheme(k)}>{label.startsWith('free-music-') ? getLocale(label) : label}</button>)
          }
          {
            source === 'jamendo' && <button className={french ? styles.chipSelected : styles.chip}
                                            onClick={() => setFrench(!french)}>{french ? '✓ ' : ''}{getLocale('free-music-french')}</button>
          }
        </div>
        <p className={styles.help}>{getLocale('free-music-help-' + source)}</p>
        {error && <p className={styles.error}>{getLocale(error)}</p>}
        <div className={styles.gridScroll}>
          {results === null && error === null && <p className={styles.help}>{getLocale('wifi-settings-loading')}</p>}
          {results !== null && !results.length && error === null && <p className={styles.help}>{getLocale('free-music-empty')}</p>}
          <div className={styles.grid}>
            {
              (results || []).map((item) => <FreeMusicCard key={item.id}
                                                           item={item}
                                                           playing={playing === item.id}
                                                           followed={followed.includes(item.rss)}
                                                           onPlay={() => play(item)}
                                                           onAdd={() => add([item])}
                                                           onOpen={() => openAlbum(item)}
                                                           onFollow={() => follow(item)}/>)
            }
          </div>
        </div>
        <audio ref={audioRef} onEnded={() => setPlaying(null)}/>
      </div>
    </AppContainer>
  </>
}

export default FreeMusic
