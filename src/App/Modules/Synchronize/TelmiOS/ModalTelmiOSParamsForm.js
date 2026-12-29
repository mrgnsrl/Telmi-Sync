import { useRef } from 'react'
import { useLocale } from '../../../Components/Locale/LocaleHooks.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ButtonsContainer from '../../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextCheck from '../../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'
import InputRange from '../../../Components/Form/Input/InputRange.js'
import InputCheckbox from "../../../Components/Form/Input/InputSwitch.js";
import InputSelect from '../../../Components/Form/Input/InputSelect.js'
import InputText from '../../../Components/Form/Input/InputText.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import Form from '../../../Components/Form/Form.js'
import ModalFormAlert from '../../../Components/Form/ModalFormAlert.js'
import {useModal} from '../../../Components/Modal/ModalHooks.js'

import styles from './ModalTelmiOSParamsForm.module.scss'

const
  // Settings that depended on the time of day (the console only knows it over Wi-Fi): removed, and no longer
  // written back to the console
  REMOVED_KEYS = [
    'quietHoursStart', 'quietHoursEnd', 'quietHoursVolumeMax', 'lockHoursStart', 'lockHoursEnd',
    'quietHoursStartWeekend', 'quietHoursEndWeekend', 'quietHoursStartHoliday', 'quietHoursEndHoliday',
    'lockHoursStartWeekend', 'lockHoursEndWeekend', 'lockHoursStartHoliday', 'lockHoursEndHoliday',
    'dailyLimitMinutes', 'dailyLimitMinutesWeekend', 'dailyLimitMinutesHoliday', 'holidaysZone',
    'wifiHoursStart', 'wifiHoursEnd'
  ],
  withoutRemoved = (parameters) => Object.fromEntries(Object.entries(parameters).filter(([k]) => !REMOVED_KEYS.includes(k))),
  NIGHT_MODE_EPISODES = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16],
  NIGHT_MODE_MINUTES = [0, 15, 20, 30, 45, 60, 90, 120, 180],

  // Same limits as public/MainEvents/Helpers/TelmiOSWifiConfig.js
  // code asked on the console before its settings page: 4 digits, 6927 when never set, -1 = no code
  settingsCodeText = (code) => !Number.isInteger(code) ? '6927' : (code < 0 ? '' : String(code).padStart(4, '0')),
  checkWifi = (ssid, psk, token) => {
    const s = String(ssid || '').trim(), p = String(psk || ''), t = String(token || '').trim()
    if (s === '') {
      return null
    }
    if (s.length > 32 || /["\r\n]/.test(s)) {
      return 'wifi-ssid-invalid'
    }
    if (p !== '' && (p.length < 8 || p.length > 63 || /["\r\n]/.test(p))) {
      return 'wifi-password-invalid'
    }
    if (t !== '' && !/^\d{6}$/.test(t)) {
      return 'wifi-code-invalid'
    }
    return null
  }

// remote: settings of a console reached over Wi-Fi (same settings as with the SD card).
function ModalTelmiOSParamsForm ({parameters, remote, wifiStatus, onValidate, onClose}) {
  const
    {getLocale} = useLocale(),
    {addModal, rmModal} = useModal(),
    inputRef0 = useRef(),
    inputRef1 = useRef(),
    inputRef2 = useRef(),
    inputRef3 = useRef(),
    inputRef4 = useRef(),
    inputRef5 = useRef(),
    inputRef6 = useRef(),
    inputRef7 = useRef(),
    inputRef8 = useRef(),
    inputRef9 = useRef(),
    inputRef10 = useRef(),
    inputRef11 = useRef(),
    inputRef12 = useRef(),
    debugRef = useRef(),
    speakerRef = useRef(),
    remoteLockRef = useRef(),
    wifiSsidRef = useRef(),
    wifiPasswordRef = useRef(),
    remoteNameRef = useRef(),
    remoteTokenRef = useRef(),
    wifiModeRef = useRef(),
    nightModeEpisodesRef = useRef(),
    nightModeMinutesRef = useRef(),
    nightLightRef = useRef(),
    settingsCodeRef = useRef()
  return <ModalLayoutPadded isClosable={true}
                            onClose={onClose}>
    <ModalTitle>{getLocale('telmios-parameters')} :</ModalTitle>
    <Form>{
      (validation) => {
        return <>
          <ModalContent>
            <InputRange label={getLocale('audio-volume-startup')}
                        key="audio-volume-startup"
                        id="audio-volume-startup"
                        defaultValue={parameters.audioVolumeStartup * 100}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        ref={inputRef0}/>
            <InputRange label={getLocale('audio-volume-max')}
                        key="audio-volume-max"
                        id="audio-volume-max"
                        defaultValue={parameters.audioVolumeMax * 100}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        ref={inputRef1}/>
            <InputRange label={getLocale('screen-brightness-startup')}
                        key="screen-brightness-startup"
                        id="screen-brightness-startup"
                        defaultValue={parameters.screenBrightnessStartup * 100}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        ref={inputRef2}/>
            <InputRange label={getLocale('screen-brightness-max')}
                        key="screen-brightness-max"
                        id="screen-brightness-max"
                        defaultValue={parameters.screenBrightnessMax * 100}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        ref={inputRef3}/>
            <InputRange label={getLocale('screen-on-inactivity-time')}
                        key="screen-on-inactivity-time"
                        id="screen-on-inactivity-time"
                        defaultValue={parameters.screenOnInactivityTime / 60}
                        min={1}
                        max={10}
                        step={0.5}
                        unit="minutes"
                        required={true}
                        ref={inputRef4}/>
            <InputRange label={getLocale('screen-off-inactivity-time')}
                        key="screen-off-inactivity-time"
                        id="screen-off-inactivity-time"
                        defaultValue={parameters.screenOffInactivityTime / 60}
                        min={1}
                        max={30}
                        step={0.5}
                        unit="minutes"
                        required={true}
                        ref={inputRef5}/>
            <InputRange label={getLocale('music-inactivity-time')}
                        key="music-inactivity-time"
                        id="music-inactivity-time"
                        defaultValue={parameters.musicInactivityTime / 3600}
                        min={0.1}
                        max={3}
                        step={0.1}
                        unit={getLocale('hours')}
                        required={true}
                        ref={inputRef6}/>
            <InputCheckbox label={getLocale('story-display-tiles')}
                        key="story-display-tiles"
                        id="story-display-tiles"
                        defaultValue={parameters.storyDisplayTiles}
                        ref={inputRef7}/>
            <InputCheckbox label={getLocale('story-enable-night-mode')}
                        key="story-enable-night-mode"
                        id="story-enable-night-mode"
                        defaultValue={!parameters.storyDisableNightMode}
                        ref={inputRef8}/>
            <InputSelect label={getLocale('night-mode-episodes')}
                         key="night-mode-episodes"
                         id="night-mode-episodes"
                         defaultValue={String(NIGHT_MODE_EPISODES.includes(parameters.nightModeEpisodes) ? parameters.nightModeEpisodes : 16)}
                         options={NIGHT_MODE_EPISODES.map((n) => ({value: String(n), text: n === 16 ? getLocale('night-mode-episodes-max') : String(n)}))}
                         ref={nightModeEpisodesRef}/>
            <InputSelect label={getLocale('night-mode-minutes')}
                         key="night-mode-minutes"
                         id="night-mode-minutes"
                         defaultValue={String(NIGHT_MODE_MINUTES.includes(parameters.nightModeMinutes) ? parameters.nightModeMinutes : 0)}
                         options={NIGHT_MODE_MINUTES.map((m) => ({value: String(m), text: m === 0 ? getLocale('night-mode-minutes-none') : getLocale('minutes-n', m)}))}
                         ref={nightModeMinutesRef}/>
            <p className={styles.sectionHelp}>{getLocale('night-mode-limits-help')}</p>
            <InputCheckbox label={getLocale('story-enable-timeline')}
                        key="story-enable-timeline"
                        id="story-enable-timeline"
                        defaultValue={!parameters.storyDisableTimeline}
                        ref={inputRef9}/>
            <InputCheckbox label={getLocale('music-enable-repeat-modes')}
                        key="music-enable-repeat-mode"
                        id="music-enable-repeat-mode"
                        defaultValue={!parameters.musicDisableRepeatModes}
                        ref={inputRef10}/>
            <InputRange label={getLocale('sleep-timer')}
                        key="sleep-timer"
                        id="sleep-timer"
                        defaultValue={parameters.sleepTimerMinutes || 0}
                        min={0}
                        max={120}
                        step={5}
                        unit="minutes"
                        ref={inputRef12}/>
            <InputSelect label={getLocale('speaker-profile')}
                         key="speaker-profile"
                         id="speaker-profile"
                         defaultValue={String(parameters.speakerProfile === undefined ? 1 : parameters.speakerProfile)}
                         options={[
                           {value: '0', text: getLocale('speaker-profile-off')},
                           {value: '1', text: getLocale('speaker-profile-soft')},
                           {value: '2', text: getLocale('speaker-profile-strong')},
                           {value: '3', text: getLocale('speaker-profile-big')},
                           {value: '4', text: getLocale('speaker-profile-big-bass')}
                         ]}
                         ref={speakerRef}/>
            <h3 className={styles.sectionTitle}>{getLocale('parents-lock')}</h3>
            <InputCheckbox label={getLocale('remote-lock')}
                           key="remote-lock"
                           id="remote-lock"
                           defaultValue={parameters.remoteLock === true}
                           ref={remoteLockRef}/>
            <InputSelect label={getLocale('night-light-duration')}
                         key="night-light-duration"
                         id="night-light-duration"
                         defaultValue={String(parameters.nightLightMinutes || 30)}
                         options={[15, 30, 45, 60, 90, 120].map((m) => ({value: String(m), text: getLocale('minutes-n', m)}))}
                         ref={nightLightRef}/>
            <InputText label={getLocale('settings-code')}
                       key="settings-code"
                       id="settings-code"
                       type="text"
                       placeholder="6927"
                       defaultValue={settingsCodeText(parameters.settingsCode)}
                       ref={settingsCodeRef}/>
            <p className={styles.sectionHelp}>{getLocale('settings-code-help')}</p>
            <InputCheckbox label={getLocale('debug-logs')}
                           key="debug-logs"
                           id="debug-logs"
                           defaultValue={parameters.debugLogs === true}
                           ref={debugRef}/>
            {
              <>
                <h3 className={styles.sectionTitle}>{getLocale('wifi-section')}</h3>
                <p className={styles.sectionHelp}>{getLocale(remote ? 'wifi-section-help-remote' : 'wifi-section-help')}</p>
                {
                  !remote && <>
                    <p className={styles.sectionHelp}>{getLocale('wifi-status-title')}</p>
                    <pre className={styles.status}>{wifiStatus || getLocale('wifi-status-none')}</pre>
                  </>
                }
                <InputSelect label={getLocale('wifi-mode')}
                             key="wifi-mode"
                             id="wifi-mode"
                             defaultValue={String([0, 1, 3].includes(parameters.wifiMode) ? parameters.wifiMode : 3)}
                             options={[
                               {value: '3', text: getLocale('wifi-mode-boot')},
                               {value: '0', text: getLocale('wifi-mode-always')},
                               {value: '1', text: getLocale('wifi-mode-charging')}
                             ]}
                             ref={wifiModeRef}/>
                <p className={styles.sectionHelp}>{getLocale('wifi-quick-menu-help')}</p>
                <InputText label={getLocale('wifi-ssid')}
                           key="wifi-ssid"
                           id="wifi-ssid"
                           type="text"
                           defaultValue={parameters.wifiSsid || ''}
                           ref={wifiSsidRef}/>
                <InputText label={getLocale('wifi-password')}
                           key="wifi-password"
                           id="wifi-password"
                           type="password"
                           defaultValue={parameters.wifiPassword || ''}
                           ref={wifiPasswordRef}/>
                <InputText label={getLocale('wifi-name')}
                           key="wifi-console-name"
                           id="wifi-console-name"
                           type="text"
                           placeholder="Telmi"
                           defaultValue={parameters.remoteName || ''}
                           ref={remoteNameRef}/>
                <InputText label={getLocale('wifi-code-optional')}
                           key="wifi-console-code"
                           id="wifi-console-code"
                           type="text"
                           placeholder="123456"
                           defaultValue={parameters.remoteToken || ''}
                           ref={remoteTokenRef}/>
              </>
            }
            {<InputSelect label={getLocale('change-boot-splashscreen')}
                         key="boot-splashscreen"
                         id="boot-splashscreen"
                         defaultValue={parameters.bootSplashscreen}
                         options={[
                           {value:'', text: getLocale('do-nothing')},
                           {value:'telmi', text: getLocale('put-telmi-picture')},
                           {value:'original', text: getLocale('restore-original-picture')}
                         ]}
                         ref={inputRef11}/>}
          </ModalContent>
          <ButtonsContainer>
            <ButtonIconTextCheck text={getLocale('save')}
                                 rounded={true}
                                 onClick={() => {
                                   // [name, ref]: values come back in the same order
                                   const fields = [
                                     ['audioVolumeStartup', inputRef0],
                                     ['audioVolumeMax', inputRef1],
                                     ['screenBrightnessStartup', inputRef2],
                                     ['screenBrightnessMax', inputRef3],
                                     ['screenOnInactivityTime', inputRef4],
                                     ['screenOffInactivityTime', inputRef5],
                                     ['musicInactivityTime', inputRef6],
                                     ['storyDisplayTiles', inputRef7],
                                     ['nightMode', inputRef8],
                                     ['timeline', inputRef9],
                                     ['repeatModes', inputRef10],
                                     ['sleepTimer', inputRef12],
                                     ['debugLogs', debugRef],
                                     ['bootSplashscreen', inputRef11],
                                     ['wifiSsid', wifiSsidRef],
                                     ['wifiPassword', wifiPasswordRef],
                                     ['remoteName', remoteNameRef],
                                     ['remoteToken', remoteTokenRef],
                                     ['speakerProfile', speakerRef],
                                     ['remoteLock', remoteLockRef],
                                     ['nightLight', nightLightRef],
                                     ['wifiMode', wifiModeRef],
                                     ['settingsCode', settingsCodeRef],
                                     ['nightModeEpisodes', nightModeEpisodesRef],
                                     ['nightModeMinutes', nightModeMinutesRef]
                                   ]
                                   validation(
                                     fields.map(([, ref]) => ref),
                                     (list) => {
                                       const values = Object.fromEntries(fields.map(([name], k) => [name, list[k]]))
                                       const settingsCode = String(values.settingsCode || '').trim()
                                       const wifiError = settingsCode !== '' && !/^\d{4}$/.test(settingsCode)
                                         ? 'settings-code-invalid'
                                         : checkWifi(values.wifiSsid, values.wifiPassword, values.remoteToken)
                                       if (wifiError !== null) {
                                         return addModal((key) => {
                                           const modal = <ModalFormAlert key={key}
                                                                         message={getLocale(wifiError)}
                                                                         onClose={() => rmModal(modal)}/>
                                           return modal
                                         })
                                       }
                                       const wifiMode = parseInt(values.wifiMode, 10)
                                       onValidate({
                                         ...withoutRemoved(parameters),
                                         audioVolumeStartup: values.audioVolumeStartup / 100,
                                         audioVolumeMax: values.audioVolumeMax / 100,
                                         screenBrightnessStartup: values.screenBrightnessStartup / 100,
                                         screenBrightnessMax: values.screenBrightnessMax / 100,
                                         screenOnInactivityTime: values.screenOnInactivityTime * 60,
                                         screenOffInactivityTime: values.screenOffInactivityTime * 60,
                                         musicInactivityTime: values.musicInactivityTime * 3600,
                                         storyDisplayTiles: values.storyDisplayTiles,
                                         storyDisableNightMode: !values.nightMode,
                                         storyDisableTimeline: !values.timeline,
                                         musicDisableRepeatModes: !values.repeatModes,
                                         sleepTimerMinutes: Math.round(Number(values.sleepTimer)),
                                         debugLogs: values.debugLogs === true,
                                         bootSplashscreen: values.bootSplashscreen,
                                         wifiSsid: String(values.wifiSsid || '').trim(),
                                         wifiPassword: String(values.wifiPassword || ''),
                                         remoteName: String(values.remoteName || '').trim(),
                                         remoteToken: String(values.remoteToken || '').trim(),
                                         speakerProfile: parseInt(values.speakerProfile, 10) || 0,
                                         remoteLock: values.remoteLock === true,
                                         nightLightMinutes: parseInt(values.nightLight, 10) || 30,
                                         wifiMode: [0, 1, 3].includes(wifiMode) ? wifiMode : 3,
                                         settingsCode: settingsCode === '' ? -1 : parseInt(settingsCode, 10),
                                         nightModeEpisodes: parseInt(values.nightModeEpisodes, 10) || 16,
                                         nightModeMinutes: parseInt(values.nightModeMinutes, 10) || 0
                                       })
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

export default ModalTelmiOSParamsForm
