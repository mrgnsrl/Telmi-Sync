import {useEffect, useRef, useState} from 'react'
import {useLocale} from '../../Components/Locale/LocaleHooks.js'
import {useTelmiSyncParams} from '../../Components/TelmiSyncParams/TelmiSyncParamsHooks.js'
import {useElectronEmitter, useElectronListener} from '../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../Components/Modal/ModalLayoutPadded.js'
import ButtonsContainer from '../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextCheck from '../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'
import InputSelect from '../../Components/Form/Input/InputSelect.js'
import InputSwitch from '../../Components/Form/Input/InputSwitch.js'
import InputText from '../../Components/Form/Input/InputText.js'
import {seasonPackLabels} from '../Stores/Store/AudioList/SeasonPackLabels.js'
import ModalTitle from '../../Components/Modal/ModalTitle.js'
import ModalContent from '../../Components/Modal/ModalContent.js'
import Form from '../../Components/Form/Form.js'
import LibraryLocation from './LibraryLocation.js'

function ModalTelmiSyncParamsForm({onClose}) {
  const
    {getLocale} = useLocale(),
    {params, saveParams} = useTelmiSyncParams(),
    [audioDevices, setAudioDevices] = useState([]),
    [appVersion, setAppVersion] = useState(''),
    inputRef0 = useRef(),
    inputRef1 = useRef(),
    autoDownloadRef = useRef(),
    backgroundRef = useRef(),
    jamendoRef = useRef(),
    audioQualityRef = useRef(),
    removeAdsRef = useRef()

  useEffect(
    () => {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          setAudioDevices(
            devices
              .filter((v) => v.kind === 'audioinput')
              .map((v) => ({value: v.deviceId, text: v.label}))
          )
        })
    },
    []
  )

  useElectronEmitter('app-version-get', [])
  useElectronListener('app-version', (data) => setAppVersion(' v' + data), [])

  return <ModalLayoutPadded isClosable={true}
                            onClose={onClose}>
    <ModalTitle>{getLocale('telmi-sync-parameters', appVersion)} :</ModalTitle>
    <Form>{
      (validation) => {
        return <>
          <ModalContent>
            <InputSelect label={getLocale('audio-microphone-select')}
                         key="audio-microphone-select"
                         id="audio-microphone-select"
                         defaultValue={params.microphone}
                         options={audioDevices}
                         ref={inputRef0}/>
            <InputSelect label={getLocale('audio-piper-voice')}
                         key="audio-piper-voice"
                         id="audio-piper-voice"
                         defaultValue={params.piper.voice + '/' + params.piper.speaker}
                         options={[
                           {value: 'fr_FR-beatrice/0', text: 'Béatrice'},
                           {value: 'fr_FR-dantsu/0', text: 'DantSu'},
                         ]}
                         ref={inputRef1}/>
            <InputSwitch label={getLocale('podcasts-auto-download')}
                         key="podcasts-auto-download"
                         id="podcasts-auto-download"
                         defaultValue={params.podcastsAutoDownload === true}
                         ref={autoDownloadRef}/>
            <p>{getLocale('podcasts-auto-download-help')}</p>
            <InputSelect label={getLocale('podcasts-audio-quality')}
                         key="podcasts-audio-quality"
                         id="podcasts-audio-quality"
                         defaultValue={params.podcastsAudioQuality === 'compact' ? 'compact' : 'standard'}
                         options={[
                           {value: 'standard', text: getLocale('podcasts-audio-quality-standard')},
                           {value: 'compact', text: getLocale('podcasts-audio-quality-compact')}
                         ]}
                         ref={audioQualityRef}/>
            <p>{getLocale('podcasts-audio-quality-help')}</p>
            <InputSwitch label={getLocale('podcasts-remove-ads')}
                         key="podcasts-remove-ads"
                         id="podcasts-remove-ads"
                         defaultValue={params.podcastsRemoveAds === true}
                         ref={removeAdsRef}/>
            <p>{getLocale('podcasts-remove-ads-help')}</p>
            <InputSwitch label={getLocale('downloads-in-background')}
                         key="downloads-in-background"
                         id="downloads-in-background"
                         defaultValue={params.downloadsInBackground !== false}
                         ref={backgroundRef}/>
            <InputText label={getLocale('jamendo-client-id')}
                       key="jamendo-client-id"
                       id="jamendo-client-id"
                       type="text"
                       defaultValue={params.jamendoClientId || ''}
                       placeholder="ex. 1a2b3c4d"
                       required={false}
                       ref={jamendoRef}/>
            <p>{getLocale('jamendo-client-id-help')}</p>
            <LibraryLocation/>
          </ModalContent>
          <ButtonsContainer>
            <ButtonIconTextCheck text={getLocale('save')}
                                 rounded={true}
                                 onClick={() => {
                                   validation(
                                     [
                                       inputRef0,
                                       inputRef1,
                                       autoDownloadRef,
                                       backgroundRef,
                                       jamendoRef,
                                       audioQualityRef,
                                       removeAdsRef
                                     ],
                                     (values) => {
                                       const piper = values[1].split('/')
                                       saveParams(Object.assign(
                                         {
                                           ...params,
                                           piper: {voice: piper[0], speaker: piper[1]},
                                           podcastsAutoDownload: values[2] === true,
                                           downloadsInBackground: values[3] === true,
                                           jamendoClientId: String(values[4] || '').trim(),
                                           podcastsAudioQuality: values[5] === 'compact' ? 'compact' : 'standard',
                                           podcastsRemoveAds: values[6] === true,
                                           // texts of the packs built in the background, in the parent's language
                                           podcastsAutoOptions: {question: getLocale('which-story'), labels: seasonPackLabels(getLocale)}
                                         },
                                         values[0] !== undefined ? {microphone: values[0]} : null
                                       ))
                                       onClose()
                                     }
                                   )
                                 }}/>
          </ButtonsContainer>
        </>
      }
    }</Form>
  </ModalLayoutPadded>
}

export default ModalTelmiSyncParamsForm
