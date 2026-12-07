import {useRef, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../Components/Modal/ModalTitle.js'
import ModalContent from '../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextDownload from '../../Components/Buttons/IconsTexts/ButtonIconTextDownload.js'

import styles from './FreeMusic.module.scss'

// Tracks of an Internet Archive album: listen, add one, or add the whole album.
function ModalFreeMusicAlbum({album, onAdd, onClose}) {
  const
    {getLocale} = useLocale(),
    [tracks, setTracks] = useState(null),
    [error, setError] = useState(null),
    [playing, setPlaying] = useState(null),
    audioRef = useRef(null)

  useElectronListener('free-music-album-data', (id, list, err) => {
    if (id === album.id) {
      setTracks(list)
      setError(err)
    }
  }, [album.id, setTracks, setError])
  useElectronEmitter('free-music-album-get', [album])

  const play = (t) => {
    const audio = audioRef.current
    if (playing === t.id) {
      audio.pause()
      return setPlaying(null)
    }
    audio.src = t.audio
    audio.play().catch(() => setPlaying(null))
    setPlaying(t.id)
  }

  return <ModalLayoutPadded isClosable={true} onClose={() => {
    if (audioRef.current) {
      audioRef.current.pause()
    }
    onClose()
  }}>
    <ModalTitle>{album.title}</ModalTitle>
    <ModalContent>
      <p className={styles.help}>{album.artist}{album.license ? ' · ' + album.license : ''}</p>
      {error && <p className={styles.error}>{getLocale(error)}</p>}
      {tracks === null && error === null && <p className={styles.help}>{getLocale('wifi-settings-loading')}</p>}
      {tracks !== null && !tracks.length && <p className={styles.help}>{getLocale('free-music-no-mp3')}</p>}
      <ol className={styles.trackList}>
        {
          (tracks || []).map((t) => <li key={t.id} className={styles.trackRow}>
            <button className={styles.button} onClick={() => play(t)}>{playing === t.id ? '❚❚' : '▶'}</button>
            <span className={styles.trackTitle}>{t.title}</span>
            <button className={styles.buttonPrimary} onClick={() => onAdd([t])}>+</button>
          </li>)
        }
      </ol>
      <audio ref={audioRef} onEnded={() => setPlaying(null)}/>
    </ModalContent>
    {
      tracks !== null && tracks.length > 0 && <ButtonsContainer>
        <ButtonIconTextDownload text={getLocale('free-music-add-album', tracks.length)}
                                rounded={true}
                                onClick={() => {
                                  onAdd(tracks)
                                  onClose()
                                }}/>
      </ButtonsContainer>
    }
  </ModalLayoutPadded>
}

export default ModalFreeMusicAlbum
