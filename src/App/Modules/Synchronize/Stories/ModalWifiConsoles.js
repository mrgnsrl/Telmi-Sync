import {useCallback, useEffect, useMemo, useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useModal} from '../../../Components/Modal/ModalHooks.js'
import {useLocalStories} from '../../../Components/LocalStories/LocalStoriesHooks.js'
import {useLocalMusic} from '../../../Components/LocalMusic/LocalMusicHooks.js'
import {useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextPlus from '../../../Components/Buttons/IconsTexts/ButtonIconTextPlus.js'
import ButtonIconTextCheck from '../../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'
import ModalElectronTaskVisualizer from '../../../Components/Electron/Modal/ModalElectronTaskVisualizer.js'
import ModalWifiConsoleForm from './ModalWifiConsoleForm.js'
import ModalWifiConsoleParams from './ModalWifiConsoleParams.js'
import ModalWifiConsoleLogs from './ModalWifiConsoleLogs.js'
import ModalWifiConsoleContent from './ModalWifiConsoleContent.js'
import ModalWifiConsolePair from './ModalWifiConsolePair.js'
import ModalWifiConsoleStats from './ModalWifiConsoleStats.js'
import ModalDialogConfirm from '../../../Components/Modal/Templates/ModalDialogs/ModalDialogConfirm.js'

import styles from './WifiConsoles.module.scss'

const {ipcRenderer} = window.require('electron')

const toGigabytes = (bytes) => (bytes / 1073741824).toFixed(1)

// Same rule as compareStories in public/MainEvents/Helpers/TelmiRemote.js (a pack on the console under another id,
// recognised by its title or its podcast season, is "elsewhere": not offered again).
const normalizePackTitle = (title) => String(title || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
export const packKeys = (s) => [
  s.uuid ? 'id:' + s.uuid : null,
  normalizePackTitle(s.title) !== '' ? 'title:' + normalizePackTitle(s.title) : null,
  s.series && s.seasonLabel ? 'season:' + normalizePackTitle(s.series) + '|' + normalizePackTitle(s.seasonLabel) : null
].filter((k) => k !== null)
const compare = (local, remote) => {
  const
    versions = new Map((remote || []).filter((s) => s.uuid).map((s) => [s.uuid, s.version || 0])),
    remoteKeys = new Set((remote || []).flatMap(packKeys)),
    result = {upToDate: [], outdated: [], missing: [], elsewhere: []}
  local.forEach((s) => {
    if (versions.has(s.uuid)) {
      result[versions.get(s.uuid) < (s.version || 0) ? 'outdated' : 'upToDate'].push(s)
    } else if (packKeys(s).some((k) => remoteKeys.has(k))) {
      result.elsewhere.push(s)
    } else {
      result.missing.push(s)
    }
  })
  return result
}

const noop = () => {}

// Same rule as missingMusic in public/MainEvents/Helpers/TelmiRemote.js.
const missingMusic = (local, remoteFiles) => {
  const remote = new Set((remoteFiles || []).filter((f) => f.toLowerCase().endsWith('.mp3')).map((f) => f.slice(0, -4)))
  return local.filter((m) => !remote.has(m.id))
}

function ModalWifiConsoles({selectedStories = [], setSelectedStories = noop, onClose}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    localStories = useLocalStories(),
    localMusic = useLocalMusic(),
    [consoles, setConsoles] = useState(null),
    [found, setFound] = useState([]),
    [scanning, setScanning] = useState(false),
    [error, setError] = useState(null),
    [notice, setNotice] = useState(null)

  useElectronListener('wifi-consoles-data', (c) => setConsoles(c), [setConsoles])
  useElectronListener('wifi-consoles-scan-data', (f, scanError) => {
    setFound(f)
    setScanning(false)
    setError(scanError || null)
  }, [setFound, setScanning, setError])
  useElectronListener('wifi-consoles-add-error', (e) => setError(e), [setError])
  useElectronListener('wifi-console-action-done', (host, channel, e) => setError(e), [setError])
  useElectronListener('wifi-console-parameters-saved', (host, e) => {
    setError(e)
    setNotice(e === null ? 'wifi-settings-saved' : null)
  }, [setError, setNotice])

  useEffect(
    () => {
      ipcRenderer.send('wifi-consoles-get')
      const timer = setInterval(() => ipcRenderer.send('wifi-consoles-get'), 8000)
      return () => clearInterval(timer)
    },
    []
  )

  const
    onScan = useCallback(
      () => {
        setScanning(true)
        ipcRenderer.send('wifi-consoles-scan')
      },
      [setScanning]
    ),

    onAdd = useCallback(
      (defaultHost) => addModal((key) => {
        const form = <ModalWifiConsoleForm key={key}
                                           defaultHost={defaultHost}
                                           onClose={() => rmModal(form)}
                                           onValidate={(host, token, name) => {
                                             rmModal(form)
                                             setError(null)
                                             setFound((f) => f.filter((x) => x.host !== host))
                                             ipcRenderer.send('wifi-consoles-add', host, token, name)
                                           }}/>
        return form
      }),
      [addModal, rmModal]
    ),

    onSend = useCallback(
      (c, stories) => addModal((key) => {
        const modal = <ModalElectronTaskVisualizer key={key}
                                                   taskName="stories-transfer-wifi"
                                                   taskCancellable={true}
                                                   dataSent={[c.host, c.token, stories]}
                                                   onClose={() => {
                                                     rmModal(modal)
                                                     setSelectedStories([])
                                                     ipcRenderer.send('wifi-consoles-get')
                                                   }}/>
        return modal
      }),
      [addModal, rmModal, setSelectedStories]
    ),

    onSendMusic = useCallback(
      (c, musics) => addModal((key) => {
        const modal = <ModalElectronTaskVisualizer key={key}
                                                   taskName="music-transfer-wifi"
                                                   taskCancellable={true}
                                                   dataSent={[c.host, c.token, musics]}
                                                   onClose={() => {
                                                     rmModal(modal)
                                                     ipcRenderer.send('wifi-consoles-get')
                                                   }}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onUpdateTelmiOS = useCallback(
      (c) => addModal((key) => {
        const modal = <ModalElectronTaskVisualizer key={key}
                                                   taskName="telmios-wifi-update"
                                                   taskCancellable={true}
                                                   dataSent={[c.host, c.token, c.name || c.host]}
                                                   onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onContent = useCallback(
      (c) => addModal((key) => {
        const modal = <ModalWifiConsoleContent key={key} console={c} onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onPower = useCallback(
      (c, action) => addModal((key) => {
        const modal = <ModalDialogConfirm key={key}
                                          title={getLocale(action === 'reboot' ? 'wifi-reboot' : 'wifi-shutdown')}
                                          message={getLocale(action === 'reboot' ? 'wifi-reboot-confirm' : 'wifi-shutdown-confirm', c.name || c.host)}
                                          onConfirm={() => ipcRenderer.send('wifi-console-power', c.host, action)}
                                          onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal, getLocale]
    ),

    onLogs = useCallback(
      (c) => addModal((key) => {
        const modal = <ModalWifiConsoleLogs key={key} console={c} onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onPair = useCallback(
      (c) => addModal((key) => {
        const modal = <ModalWifiConsolePair key={key} console={c} onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onStats = useCallback(
      (c) => addModal((key) => {
        const modal = <ModalWifiConsoleStats key={key} console={c} onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    onSettings = useCallback(
      (c) => addModal((key) => {
        const modal = <ModalWifiConsoleParams key={key}
                                              console={c}
                                              onSaved={() => setNotice(null)}
                                              onClose={() => rmModal(modal)}/>
        return modal
      }),
      [addModal, rmModal]
    ),

    comparisons = useMemo(
      () => (consoles || []).map((c) => c.online ? {...compare(localStories, c.stories), music: missingMusic(localMusic, c.music)} : null),
      [consoles, localStories, localMusic]
    )

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-consoles')} :</ModalTitle>
    <ModalContent>
      {error && <p className={styles.error}>{getLocale(error)}</p>}
      {notice && <p className={styles.ok}>{getLocale(notice)}</p>}
      {consoles === null && <p>{getLocale('wifi-loading')}</p>}
      {consoles !== null && !consoles.length && <p>{getLocale('wifi-no-console')}</p>}
      {
        (consoles || []).map((c, i) => {
          const cmp = comparisons[i]
          return <div key={c.host} className={styles.console}>
            <div className={styles.header}>
              <span className={c.online ? styles.dotOn : styles.dotOff}/>
              <strong>{c.name || c.host}</strong>
              <span className={styles.host}>{c.host}</span>
              <button className={styles.remove}
                      title={getLocale('wifi-remove')}
                      onClick={() => ipcRenderer.send('wifi-consoles-remove', c.host)}>×</button>
            </div>
            {!c.online && <p className={styles.error}>{getLocale(c.error)}</p>}
            {
              !c.online && c.error === 'wifi-bad-code' &&
              <div className={styles.actions}>
                <ButtonIconTextCheck text={getLocale('wifi-pair')} onClick={() => onPair(c)}/>
              </div>
            }
            {c.online && c.updateRolledBack && <p className={styles.warn}>{getLocale('wifi-telmios-rolled-back')}</p>}
            {
              c.online && <p className={styles.summary}>
                {c.locked && <span className={styles.locked}>🔒 {getLocale('wifi-locked')} · </span>}
                {c.paired && <span className={styles.ok}>{getLocale('wifi-paired')} · </span>}
                {c.battery >= 0 && getLocale('wifi-battery', c.battery) + ' · '}
                {c.freeSpace !== null && getLocale('wifi-free-space', toGigabytes(c.freeSpace), toGigabytes(c.totalSpace)) + ' · '}
                {getLocale('wifi-telmios-version', c.version || '?')}
                {c.updatePending && <span className={styles.warn}>{' · ' + getLocale('wifi-telmios-update-pending')}</span>}
              </p>
            }
            {
              c.online && c.updateAvailable &&
              <div className={styles.actions}>
                <ButtonIconTextCheck text={getLocale('wifi-telmios-update', c.latestVersion)}
                                     onClick={() => onUpdateTelmiOS(c)}/>
              </div>
            }
            {
              cmp !== null && <>
                <p className={styles.summary}>
                  <span className={styles.ok}>{getLocale('wifi-up-to-date', cmp.upToDate.length)}</span>
                  {' · '}
                  <span className={cmp.outdated.length ? styles.warn : ''}>{getLocale('wifi-outdated', cmp.outdated.length)}</span>
                  {' · '}
                  <span>{getLocale('wifi-missing', cmp.missing.length)}</span>
                  {
                    cmp.elsewhere.length > 0 && <>
                      {' · '}
                      <span title={cmp.elsewhere.map((st) => st.title).join('\n')}>{getLocale('wifi-elsewhere', cmp.elsewhere.length)}</span>
                    </>
                  }
                  {' · '}
                  <span>{getLocale('wifi-music-missing', cmp.music.length)}</span>
                </p>
                {
                  cmp.outdated.length > 0 && <ul className={styles.list}>
                    {cmp.outdated.map((s) => <li key={s.uuid}>{s.title}</li>)}
                  </ul>
                }
                <div className={styles.actions}>
                  <ButtonIconTextCheck text={getLocale('wifi-settings')}
                                       onClick={() => onSettings(c)}/>
                  {
                    c.pairingSupported && <>
                      <ButtonIconTextCheck text={getLocale('wifi-stats')}
                                           onClick={() => onStats(c)}/>
                      {
                        !c.paired && <ButtonIconTextCheck text={getLocale('wifi-pair')}
                                                          title={getLocale('wifi-pair-why')}
                                                          onClick={() => onPair(c)}/>
                      }
                    </>
                  }
                  <ButtonIconTextCheck text={getLocale(c.autoSync ? 'wifi-autosync-on' : 'wifi-autosync-off')}
                                       title={getLocale('wifi-autosync-help')}
                                       onClick={() => ipcRenderer.send('wifi-console-autosync', c.host, !c.autoSync)}/>
                  <ButtonIconTextCheck text={getLocale(c.locked ? 'wifi-unlock' : 'wifi-lock')}
                                       onClick={() => ipcRenderer.send('wifi-console-lock', c.host, !c.locked)}/>
                  <ButtonIconTextCheck text={getLocale('wifi-content')}
                                       onClick={() => onContent(c)}/>
                  <ButtonIconTextCheck text={getLocale('wifi-reboot')}
                                       onClick={() => onPower(c, 'reboot')}/>
                  <ButtonIconTextCheck text={getLocale('wifi-shutdown')}
                                       onClick={() => onPower(c, 'shutdown')}/>
                  <ButtonIconTextCheck text={getLocale('wifi-logs')}
                                       onClick={() => onLogs(c)}/>
                  {
                    cmp.outdated.length > 0 &&
                    <ButtonIconTextCheck text={getLocale('wifi-update-n', cmp.outdated.length)}
                                         onClick={() => onSend(c, cmp.outdated)}/>
                  }
                  {
                    cmp.missing.length > 0 &&
                    <ButtonIconTextCheck text={getLocale('wifi-send-missing', cmp.missing.length)}
                                         onClick={() => onSend(c, cmp.missing)}/>
                  }
                  {
                    cmp.music.length > 0 &&
                    <ButtonIconTextCheck text={getLocale('wifi-send-music', cmp.music.length)}
                                         onClick={() => onSendMusic(c, cmp.music)}/>
                  }
                  {
                    selectedStories.length > 0 &&
                    <ButtonIconTextCheck text={getLocale('wifi-send-selection', selectedStories.length)}
                                         onClick={() => onSend(c, selectedStories)}/>
                  }
                </div>
              </>
            }
          </div>
        })
      }
      {
        found.length > 0 && <>
          <p>{getLocale('wifi-found')} :</p>
          {
            found.map((f) => <div key={f.host} className={styles.console}>
              <div className={styles.header}>
                <strong>{f.name}</strong>
                <span className={styles.host}>{f.host}</span>
                <ButtonIconTextPlus text={getLocale('wifi-add')} onClick={() => onAdd(f.host)}/>
              </div>
            </div>)
          }
        </>
      }
    </ModalContent>
    <ButtonsContainer>
      <ButtonIconTextPlus text={getLocale('wifi-add-console')} rounded={true} onClick={() => onAdd('')}/>
      <ButtonIconTextCheck text={getLocale(scanning ? 'wifi-scanning' : 'wifi-scan')} rounded={true} onClick={onScan}/>
    </ButtonsContainer>
  </ModalLayoutPadded>
}

export default ModalWifiConsoles
