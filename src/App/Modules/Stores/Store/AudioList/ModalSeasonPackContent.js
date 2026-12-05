import {useLocale} from '../../../../Components/Locale/LocaleHooks.js'
import ModalLayoutPadded from '../../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextDownload from '../../../../Components/Buttons/IconsTexts/ButtonIconTextDownload.js'

import styles from './StoreAudioList.module.scss'

const formatDate = (date) => {
  const d = date ? new Date(date) : null
  return d === null || isNaN(d.getTime()) || d.getFullYear() < 1990 ? '' : d.toLocaleDateString(undefined, {day: 'numeric', month: 'short', year: 'numeric'})
}

// Content of a season pack before (or after) it is built: its episodes in the order of the console.
function ModalSeasonPackContent({pack, name, onBuild, onClose}) {
  const {getLocale} = useLocale()

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{name}</ModalTitle>
    <ModalContent>
      <p>
        {getLocale('season-packs-episodes', pack.count)}
        {pack.status === 'update' && ' · ' + getLocale('season-packs-status-update', pack.newCount)}
        {pack.status === 'uptodate' && ' · ' + getLocale('season-packs-status-uptodate')}
      </p>
      <ol className={styles.packContentList}>
        {
          (pack.episodes || []).map((e, i) => <li key={i} className={styles.packContentRow}>
            <span className={styles.packContentNumber}>{i + 1}</span>
            {e.image && <img className={styles.packContentImage} src={e.image} alt="" loading="lazy"/>}
            <span className={styles.packContentTitle}>{e.title}</span>
            {e.isNew && <span className={styles.packContentNew}>{getLocale('new')}</span>}
            <span className={styles.packContentDate}>{formatDate(e.date)}</span>
          </li>)
        }
      </ol>
    </ModalContent>
    {
      onBuild !== null && <ButtonsContainer>
        <ButtonIconTextDownload text={getLocale(pack.status === 'update' ? 'season-packs-status-update' : 'season-packs-status-new', pack.newCount)}
                                rounded={true}
                                onClick={onBuild}/>
      </ButtonsContainer>
    }
  </ModalLayoutPadded>
}

export default ModalSeasonPackContent
