import {useLocale} from '../../Components/Locale/LocaleHooks.js'

import styles from './Podcasts.module.scss'

// badge: followed podcast summary (packs state); onFollow: discovery card
function PodcastCard({title, subtitle, image, badge, followed, onClick, onFollow}) {
  const {getLocale} = useLocale()

  let status = null
  if (badge) {
    if (badge.error) {
      status = <span className={styles.badgeError}>{getLocale(badge.error)}</span>
    } else if (badge.packs && badge.packs.built === 0) {
      status = <span className={styles.badgeNew}>{getLocale('podcasts-badge-none', badge.packs.total)}</span>
    } else if (badge.packs && badge.packs.update + badge.packs.new > 0) {
      status = <span className={styles.badgeUpdate}>
        {badge.packs.newEpisodes > 0 ? getLocale('podcasts-badge-episodes', badge.packs.newEpisodes) : getLocale('podcasts-badge-packs', badge.packs.update + badge.packs.new)}
      </span>
    } else if (badge.packs) {
      status = <span className={styles.badgeOk}>✓ {getLocale('podcasts-badge-ok')}</span>
    }
  }

  return <div className={[styles.card, onClick ? styles.cardClickable : ''].join(' ')} onClick={onClick}>
    {image ? <img className={styles.cardImage} src={image} alt="" loading="lazy"/> : <div className={styles.cardImage}/>}
    <div className={styles.cardBody}>
      <span className={styles.cardTitle} title={title}>{title}</span>
      {subtitle && <span className={styles.cardSubtitle}>{subtitle}</span>}
      {status}
      {
        onFollow && (followed
          ? <span className={styles.badgeOk}>✓ {getLocale('podcast-followed')}</span>
          : <button className={styles.followButton} onClick={(e) => {
            e.stopPropagation()
            onFollow()
          }}>+ {getLocale('podcast-follow')}</button>)
      }
    </div>
  </div>
}

export default PodcastCard
