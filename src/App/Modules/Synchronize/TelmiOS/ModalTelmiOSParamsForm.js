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
  // Quiet hours are stored in minutes since midnight, edited as HH:MM.
  minutesToTime = (m) => {
    const v = Number.isInteger(m) ? m : 0
    return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0')
  },
  // Weekend / holiday times: empty = same as a school day (-1)
  minutesToTimeOrEmpty = (m) => Number.isInteger(m) && m >= 0 ? minutesToTime(m) : '',
  timeToMinutesOrSame = (t) => String(t || '').trim() === '' ? -1 : timeToMinutes(t),
  limitOptions = (getLocale, withSame) => [
    ...(withSame ? [{value: '-1', text: getLocale('schedule-same-as-school')}] : []),
    {value: '0', text: getLocale('daily-limit-none')},
    ...[15, 30, 45, 60, 90, 120, 180].map((m) => ({value: String(m), text: getLocale('minutes-n', m)}))
  ],
  limitValue = (v, withSame) => String(Number.isInteger(v) && v >= (withSame ? -1 : 0) ? v : (withSame ? -1 : 0)),
  timeToMinutes = (t) => {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim())
    if (match === null) {
      return 0
    }
    return Math.min(23, parseInt(match[1], 10)) * 60 + Math.min(59, parseInt(match[2], 10))
  },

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
    inputRef13 = useRef(),
    inputRef14 = useRef(),
    inputRef15 = useRef(),
    debugRef = useRef(),
    speakerRef = useRef(),
    remoteLockRef = useRef(),
    lockStartRef = useRef(),
    lockEndRef = useRef(),
    wifiSsidRef = useRef(),
    wifiPasswordRef = useRef(),
    remoteNameRef = useRef(),
    remoteTokenRef = useRef(),
    // schedules by kind of day, daily limit, Wi-Fi on demand, night light
    limitRef = useRef(),
    limitWeekendRef = useRef(),
    limitHolidayRef = useRef(),
    quietStartWeekendRef = useRef(),
    quietEndWeekendRef = useRef(),
    quietStartHolidayRef = useRef(),
    quietEndHolidayRef = useRef(),
    lockStartWeekendRef = useRef(),
    lockEndWeekendRef = useRef(),
    lockStartHolidayRef = useRef(),
    lockEndHolidayRef = useRef(),
    zoneRef = useRef(),
    wifiModeRef = useRef(),
    wifiStartRef = useRef(),
    wifiEndRef = useRef(),
    nightLightRef = useRef(),
    settingsCodeRef = useRef(),
    timeField = (labelKey, id, value, ref) => <InputText label={getLocale(labelKey)}
                                                         key={id}
                                                         id={id}
                                                         type="time"
                                                         defaultValue={value}
                                                         ref={ref}/>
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
            <InputText label={getLocale('quiet-hours-start')}
                       key="quiet-hours-start"
                       id="quiet-hours-start"
                       type="time"
                       defaultValue={minutesToTime(parameters.quietHoursStart)}
                       ref={inputRef13}/>
            <InputText label={getLocale('quiet-hours-end')}
                       key="quiet-hours-end"
                       id="quiet-hours-end"
                       type="time"
                       defaultValue={minutesToTime(parameters.quietHoursEnd)}
                       ref={inputRef14}/>
            <InputRange label={getLocale('quiet-hours-volume-max')}
                        key="quiet-hours-volume-max"
                        id="quiet-hours-volume-max"
                        defaultValue={(parameters.quietHoursVolumeMax === undefined ? 0.3 : parameters.quietHoursVolumeMax) * 100}
                        min={0}
                        max={100}
                        step={1}
                        unit="%"
                        ref={inputRef15}/>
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
            <InputText label={getLocale('lock-hours-start')}
                       key="lock-hours-start"
                       id="lock-hours-start"
                       type="time"
                       defaultValue={minutesToTime(parameters.lockHoursStart)}
                       ref={lockStartRef}/>
            <InputText label={getLocale('lock-hours-end')}
                       key="lock-hours-end"
                       id="lock-hours-end"
                       type="time"
                       defaultValue={minutesToTime(parameters.lockHoursEnd)}
                       ref={lockEndRef}/>
            <h3 className={styles.sectionTitle}>{getLocale('schedules-section')}</h3>
            <p className={styles.sectionHelp}>{getLocale('schedules-section-help')}</p>
            <InputSelect label={getLocale('daily-limit')}
                         key="daily-limit"
                         id="daily-limit"
                         defaultValue={limitValue(parameters.dailyLimitMinutes, false)}
                         options={limitOptions(getLocale, false)}
                         ref={limitRef}/>
            <InputSelect label={getLocale('daily-limit-weekend')}
                         key="daily-limit-weekend"
                         id="daily-limit-weekend"
                         defaultValue={limitValue(parameters.dailyLimitMinutesWeekend, true)}
                         options={limitOptions(getLocale, true)}
                         ref={limitWeekendRef}/>
            <InputSelect label={getLocale('daily-limit-holiday')}
                         key="daily-limit-holiday"
                         id="daily-limit-holiday"
                         defaultValue={limitValue(parameters.dailyLimitMinutesHoliday, true)}
                         options={limitOptions(getLocale, true)}
                         ref={limitHolidayRef}/>
            {timeField('lock-hours-start-weekend', 'lock-hours-start-weekend', minutesToTimeOrEmpty(parameters.lockHoursStartWeekend), lockStartWeekendRef)}
            {timeField('lock-hours-end-weekend', 'lock-hours-end-weekend', minutesToTimeOrEmpty(parameters.lockHoursEndWeekend), lockEndWeekendRef)}
            {timeField('lock-hours-start-holiday', 'lock-hours-start-holiday', minutesToTimeOrEmpty(parameters.lockHoursStartHoliday), lockStartHolidayRef)}
            {timeField('lock-hours-end-holiday', 'lock-hours-end-holiday', minutesToTimeOrEmpty(parameters.lockHoursEndHoliday), lockEndHolidayRef)}
            {timeField('quiet-hours-start-weekend', 'quiet-hours-start-weekend', minutesToTimeOrEmpty(parameters.quietHoursStartWeekend), quietStartWeekendRef)}
            {timeField('quiet-hours-end-weekend', 'quiet-hours-end-weekend', minutesToTimeOrEmpty(parameters.quietHoursEndWeekend), quietEndWeekendRef)}
            {timeField('quiet-hours-start-holiday', 'quiet-hours-start-holiday', minutesToTimeOrEmpty(parameters.quietHoursStartHoliday), quietStartHolidayRef)}
            {timeField('quiet-hours-end-holiday', 'quiet-hours-end-holiday', minutesToTimeOrEmpty(parameters.quietHoursEndHoliday), quietEndHolidayRef)}
            <InputSelect label={getLocale('holidays-zone')}
                         key="holidays-zone"
                         id="holidays-zone"
                         defaultValue={parameters.holidaysZone || ''}
                         options={[
                           {value: '', text: getLocale('holidays-zone-none')},
                           {value: 'Zone A', text: 'Zone A'},
                           {value: 'Zone B', text: 'Zone B'},
                           {value: 'Zone C', text: 'Zone C'},
                           {value: 'Corse', text: 'Corse'}
                         ]}
                         ref={zoneRef}/>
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
                             defaultValue={String(Number.isInteger(parameters.wifiMode) ? parameters.wifiMode : 3)}
                             options={[
                               {value: '3', text: getLocale('wifi-mode-boot')},
                               {value: '0', text: getLocale('wifi-mode-always')},
                               {value: '1', text: getLocale('wifi-mode-charging')},
                               {value: '2', text: getLocale('wifi-mode-hours')}
                             ]}
                             ref={wifiModeRef}/>
                {timeField('wifi-hours-start', 'wifi-hours-start', minutesToTime(parameters.wifiHoursStart), wifiStartRef)}
                {timeField('wifi-hours-end', 'wifi-hours-end', minutesToTime(parameters.wifiHoursEnd), wifiEndRef)}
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
                                   validation(
                                     [
                                       inputRef0,
                                       inputRef1,
                                       inputRef2,
                                       inputRef3,
                                       inputRef4,
                                       inputRef5,
                                       inputRef6,
                                       inputRef7,
                                       inputRef8,
                                       inputRef9,
                                       inputRef10,
                                       inputRef12,
                                       inputRef13,
                                       inputRef14,
                                       inputRef15,
                                       debugRef,
                                       inputRef11,
                                       wifiSsidRef,
                                       wifiPasswordRef,
                                       remoteNameRef,
                                       remoteTokenRef,
                                       speakerRef,
                                       remoteLockRef,
                                       lockStartRef,
                                       lockEndRef,
                                       limitRef,
                                       limitWeekendRef,
                                       limitHolidayRef,
                                       lockStartWeekendRef,
                                       lockEndWeekendRef,
                                       lockStartHolidayRef,
                                       lockEndHolidayRef,
                                       quietStartWeekendRef,
                                       quietEndWeekendRef,
                                       quietStartHolidayRef,
                                       quietEndHolidayRef,
                                       zoneRef,
                                       nightLightRef,
                                       wifiModeRef,
                                       wifiStartRef,
                                       wifiEndRef,
                                       settingsCodeRef
                                     ],
                                     (values) => {
                                       const settingsCode = String(values[41] || '').trim()
                                       const wifiError = settingsCode !== '' && !/^\d{4}$/.test(settingsCode)
                                         ? 'settings-code-invalid'
                                         : checkWifi(values[17], values[18], values[20])
                                       if (wifiError !== null) {
                                         return addModal((key) => {
                                           const modal = <ModalFormAlert key={key}
                                                                         message={getLocale(wifiError)}
                                                                         onClose={() => rmModal(modal)}/>
                                           return modal
                                         })
                                       }
                                       onValidate({
                                         ...parameters,
                                         audioVolumeStartup: values[0] / 100,
                                         audioVolumeMax: values[1] / 100,
                                         screenBrightnessStartup: values[2] / 100,
                                         screenBrightnessMax: values[3] / 100,
                                         screenOnInactivityTime: values[4] * 60,
                                         screenOffInactivityTime: values[5] * 60,
                                         musicInactivityTime: values[6] * 3600,
                                         storyDisplayTiles: values[7],
                                         storyDisableNightMode: !values[8],
                                         storyDisableTimeline: !values[9],
                                         musicDisableRepeatModes: !values[10],
                                         sleepTimerMinutes: Math.round(Number(values[11])),
                                         quietHoursStart: timeToMinutes(values[12]),
                                         quietHoursEnd: timeToMinutes(values[13]),
                                         quietHoursVolumeMax: Number(values[14]) / 100,
                                         debugLogs: values[15] === true,
                                         bootSplashscreen: values[16],
                                         wifiSsid: String(values[17] || '').trim(),
                                         wifiPassword: String(values[18] || ''),
                                         remoteName: String(values[19] || '').trim(),
                                         remoteToken: String(values[20] || '').trim(),
                                         speakerProfile: parseInt(values[21], 10) || 0,
                                         remoteLock: values[22] === true,
                                         lockHoursStart: timeToMinutes(values[23]),
                                         lockHoursEnd: timeToMinutes(values[24]),
                                         dailyLimitMinutes: parseInt(values[25], 10) || 0,
                                         dailyLimitMinutesWeekend: parseInt(values[26], 10),
                                         dailyLimitMinutesHoliday: parseInt(values[27], 10),
                                         lockHoursStartWeekend: timeToMinutesOrSame(values[28]),
                                         lockHoursEndWeekend: timeToMinutesOrSame(values[29]),
                                         lockHoursStartHoliday: timeToMinutesOrSame(values[30]),
                                         lockHoursEndHoliday: timeToMinutesOrSame(values[31]),
                                         quietHoursStartWeekend: timeToMinutesOrSame(values[32]),
                                         quietHoursEndWeekend: timeToMinutesOrSame(values[33]),
                                         quietHoursStartHoliday: timeToMinutesOrSame(values[34]),
                                         quietHoursEndHoliday: timeToMinutesOrSame(values[35]),
                                         holidaysZone: String(values[36] || ''),
                                         nightLightMinutes: parseInt(values[37], 10) || 30,
                                         wifiMode: Number.isInteger(parseInt(values[38], 10)) ? parseInt(values[38], 10) : 3,
                                         wifiHoursStart: timeToMinutes(values[39]),
                                         wifiHoursEnd: timeToMinutes(values[40]),
                                         settingsCode: settingsCode === '' ? -1 : parseInt(settingsCode, 10)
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
