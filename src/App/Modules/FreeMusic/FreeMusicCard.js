import {useLocale} from '../../Components/Locale/LocaleHooks.js'

import styles from './FreeMusic.module.scss'

const formatDuration = (s) => {
  const n = Math.round(Number(s) || 0)
  return n > 0 ? Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0') : ''
}

// album (Internet Archive), track (Jamendo, classical) or book (LibriVox)
function FreeMusicCard({item, playing, followed, onPlay, onAdd, onOpen, onFollow}) {
  const {getLocale} = useLocale()

  return <div className={[styles.card, item.kind !== 'track' ? styles.cardClickable : ''].join(' ')}
              onClick={item.kind === 'album' ? onOpen : undefined}>
    {
      item.image
        ? <img className={styles.cardImage} src={item.image} alt="" loading="lazy"/>
        : <div className={styles.cardImagePlaceholder}>{item.source === 'classical' ? '🎻' : '🎵'}</div>
    }
    <div className={styles.cardBody}>
      <span className={styles.cardTitle} title={item.title}>{item.title}</span>
      <span className={styles.cardSubtitle} title={item.artist}>{item.artist}{item.duration && item.kind === 'track' ? ' · ' + formatDuration(item.duration) : ''}</span>
      {item.license && <span className={styles.license}>{item.license}</span>}
      <div className={styles.cardActions}>
        {
          item.kind === 'track' && <>
            <button className={styles.button} onClick={onPlay}>{playing ? '❚❚' : '▶'}</button>
            <button className={styles.buttonPrimary} onClick={onAdd}>+ {getLocale('free-music-add')}</button>
          </>
        }
        {
          item.kind === 'album' &&
          <button className={styles.buttonPrimary} onClick={(e) => {
            e.stopPropagation()
            onOpen()
          }}>{getLocale('free-music-see-tracks')}</button>
        }
        {
          item.kind === 'book' && (followed
            ? <span className={styles.ok}>✓ {getLocale('podcast-followed')}</span>
            : <button className={styles.buttonPrimary} onClick={onFollow}>+ {getLocale('free-music-follow-book')}</button>)
        }
      </div>
    </div>
  </div>
}

export default FreeMusicCard
