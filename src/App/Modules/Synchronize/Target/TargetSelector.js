import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import {useTarget} from './TargetProvider.js'

import styles from './Target.module.scss'

// Drop-down at the top of the right-hand pane: SD card or one of the Wi-Fi consoles.
function TargetSelector() {
  const
    {getLocale} = useLocale(),
    {target, consoles, sdPresent, setTarget} = useTarget()

  if (!consoles.length) {
    return null
  }

  return <select className={styles.selector}
                 value={target}
                 title={getLocale('sync-target')}
                 onChange={(e) => setTarget(e.target.value)}>
    <option value="sd">{getLocale(sdPresent ? 'sync-target-sd' : 'sync-target-sd-absent')}</option>
    {
      consoles.map((c) => <option key={c.host} value={c.host}>
        {'Wi-Fi · ' + (c.name || c.host) + (c.online ? '' : ' — ' + getLocale('sync-target-offline'))}
      </option>)
    }
  </select>
}

export default TargetSelector
