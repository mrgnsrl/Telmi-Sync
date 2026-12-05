import {useRef, useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextCheck from '../../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'
import InputText from '../../../Components/Form/Input/InputText.js'

import styles from './WifiConsoles.module.scss'

const {ipcRenderer} = window.require('electron')

// Pairing: the console shows a 6-digit code for 2 minutes, the parent types it here.
function ModalWifiConsolePair({console: c, onClose}) {
  const
    {getLocale} = useLocale(),
    codeRef = useRef(),
    [step, setStep] = useState('starting'),
    [error, setError] = useState(null)

  useElectronListener('wifi-console-pair-started', (host, err) => {
    if (host === c.host) {
      setStep(err === null ? 'code' : 'failed')
      setError(err)
    }
  }, [c.host, setStep, setError])
  useElectronListener('wifi-console-pair-done', (host, err) => {
    if (host !== c.host) {
      return
    }
    if (err === null) {
      return onClose()
    }
    setError(err)
    setStep(err === 'wifi-pair-bad-code' ? 'code' : 'failed')
  }, [c.host, onClose, setError, setStep])
  useElectronEmitter('wifi-console-pair-start', [c.host])

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-pair')} — {c.name || c.host}</ModalTitle>
    <ModalContent>
      {error !== null && <p className={styles.error}>{getLocale(error)}</p>}
      {step === 'starting' && <p>{getLocale('wifi-settings-loading')}</p>}
      {
        step === 'code' && <>
          <p>{getLocale('wifi-pair-help')}</p>
          <InputText label={getLocale('wifi-pair-code')}
                     id="wifi-pair-code"
                     type="text"
                     placeholder="123456"
                     autoFocus={true}
                     ref={codeRef}/>
        </>
      }
    </ModalContent>
    <ButtonsContainer>
      {
        step === 'code' && <ButtonIconTextCheck text={getLocale('wifi-pair')}
                                                rounded={true}
                                                onClick={() => {
                                                  setError(null)
                                                  setStep('checking')
                                                  ipcRenderer.send('wifi-console-pair-finish', c.host, codeRef.current ? codeRef.current.value : '')
                                                }}/>
      }
      {
        step === 'failed' && <ButtonIconTextCheck text={getLocale('wifi-pair-retry')}
                                                  rounded={true}
                                                  onClick={() => {
                                                    setError(null)
                                                    setStep('starting')
                                                    ipcRenderer.send('wifi-console-pair-start', c.host)
                                                  }}/>
      }
    </ButtonsContainer>
  </ModalLayoutPadded>
}

export default ModalWifiConsolePair
