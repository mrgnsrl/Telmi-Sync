import {useState} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useElectronEmitter, useElectronListener} from '../../../Components/Electron/Hooks/UseElectronEvent.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ModalTelmiOSParamsForm from '../TelmiOS/ModalTelmiOSParamsForm.js'

const {ipcRenderer} = window.require('electron')

// Default values of Telmi OS (app_parameters.h), for keys missing from the console file.
const DEFAULT_PARAMETERS = {
  audioVolumeStartup: 0.3,
  audioVolumeMax: 0.6,
  screenBrightnessStartup: 0.3,
  screenBrightnessMax: 0.6,
  screenOnInactivityTime: 120,
  screenOffInactivityTime: 300,
  musicInactivityTime: 3600,
  sleepTimerMinutes: 0,
  quietHoursStart: 0,
  quietHoursEnd: 0,
  quietHoursVolumeMax: 0.3,
  storyDisplayTiles: false,
  storyDisableNightMode: false,
  storyDisableTimeline: false,
  musicDisableRepeatModes: false,
  debugLogs: false,
  wifiSsid: '',
  wifiPassword: '',
  remoteName: '',
  remoteToken: '',
  bootSplashscreen: '',
  speakerProfile: 1,
  remoteLock: false,
  lockHoursStart: 0,
  lockHoursEnd: 0,
  // -1 = same as a school day
  quietHoursStartWeekend: -1,
  quietHoursEndWeekend: -1,
  quietHoursStartHoliday: -1,
  quietHoursEndHoliday: -1,
  lockHoursStartWeekend: -1,
  lockHoursEndWeekend: -1,
  lockHoursStartHoliday: -1,
  lockHoursEndHoliday: -1,
  dailyLimitMinutes: 0,
  dailyLimitMinutesWeekend: -1,
  dailyLimitMinutesHoliday: -1,
  holidaysZone: '',
  wifiMode: 3,
  wifiHoursStart: 0,
  wifiHoursEnd: 0,
  nightLightMinutes: 30,
  settingsCode: 6927
}

// Settings of a console reached over Wi-Fi: reads them, then reuses the SD card settings form.
function ModalWifiConsoleParams({console: c, onSaved, onClose}) {
  const
    {getLocale} = useLocale(),
    [parameters, setParameters] = useState(null),
    [error, setError] = useState(null)

  useElectronListener(
    'wifi-console-parameters-data',
    (host, params, err) => {
      if (host === c.host) {
        setParameters(params === null ? null : {...DEFAULT_PARAMETERS, ...params})
        setError(err)
      }
    },
    [c.host, setParameters, setError]
  )
  useElectronEmitter('wifi-console-parameters-get', [c.host])

  if (parameters !== null) {
    return <ModalTelmiOSParamsForm parameters={parameters}
                                   remote={true}
                                   onValidate={(params) => {
                                     ipcRenderer.send('wifi-console-parameters-set', c.host, params)
                                     onSaved()
                                   }}
                                   onClose={onClose}/>
  }

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-settings')} — {c.name || c.host}</ModalTitle>
    <ModalContent>
      <p>{error === null ? getLocale('wifi-settings-loading') : getLocale(error)}</p>
    </ModalContent>
  </ModalLayoutPadded>
}

export default ModalWifiConsoleParams
