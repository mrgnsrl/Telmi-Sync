import {useMemo, useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useLocalStories} from '../../../Components/LocalStories/LocalStoriesHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'

import styles from './WifiConsoles.module.scss'

const
  pad = (n) => String(n).padStart(2, '0'),
  dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
  formatDuration = (seconds) => {
    const m = Math.round((seconds || 0) / 60)
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + pad(m % 60)
  }

// Parents' dashboard: listening time per day (last 14 days) and most listened stories, from Saves/.listeningStats.
function ModalWifiConsoleStats({console: c, onClose}) {
  const
    {getLocale} = useLocale(),
    localStories = useLocalStories(),
    [stats, setStats] = useState(null),
    [error, setError] = useState(null)

  useElectronListener('wifi-console-stats-data', (host, data, err) => {
    if (host === c.host) {
      setStats(data || {})
      setError(err)
    }
  }, [c.host, setStats, setError])
  useElectronEmitter('wifi-console-stats-get', [c.host])

  const
    days = useMemo(() => {
      const list = [], values = (stats && stats.days) || {}
      for (let i = 13; i >= 0; i--) {
        const d = new Date()
        d.setDate(d.getDate() - i)
        list.push({key: dayKey(d), label: d.toLocaleDateString(undefined, {weekday: 'short', day: 'numeric'}), seconds: values[dayKey(d)] || 0})
      }
      return list
    }, [stats]),
    max = Math.max(1800, ...days.map((d) => d.seconds)),
    titles = useMemo(() => new Map(localStories.map((s) => [s.path ? s.path.split(/[\\/]/).pop() : '', s.title])), [localStories]),
    top = useMemo(() => Object.entries((stats && stats.stories) || {})
      .map(([dir, v]) => ({dir, title: titles.get(dir) || dir, seconds: v.seconds || 0, lastPlayed: v.lastPlayed || 0}))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 10), [stats, titles]),
    weekTotal = days.slice(7).reduce((a, d) => a + d.seconds, 0)

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-stats')} — {c.name || c.host}</ModalTitle>
    <ModalContent>
      {error !== null && <p className={styles.error}>{getLocale(error)}</p>}
      {stats === null && error === null && <p>{getLocale('wifi-settings-loading')}</p>}
      {
        stats !== null && error === null && <>
          <p className={styles.summary}>
            {getLocale('wifi-stats-today', formatDuration(days[13].seconds))}
            {' · '}
            {getLocale('wifi-stats-week', formatDuration(weekTotal))}
            {' · '}
            {getLocale('wifi-stats-music', formatDuration(stats.music))}
          </p>
          <div className={styles.chart}>
            {
              days.map((d) => <div key={d.key} className={styles.chartColumn} title={formatDuration(d.seconds)}>
                <div className={styles.chartBar} style={{height: Math.round(d.seconds / max * 100) + '%'}}/>
                <span className={styles.chartLabel}>{d.label}</span>
              </div>)
            }
          </div>
          <h4>{getLocale('wifi-stats-top')}</h4>
          {!top.length && <p>{getLocale('wifi-stats-empty')}</p>}
          <ul className={styles.list}>
            {top.map((s) => <li key={s.dir}>{s.title} — {formatDuration(s.seconds)}</li>)}
          </ul>
        </>
      }
    </ModalContent>
  </ModalLayoutPadded>
}

export default ModalWifiConsoleStats
