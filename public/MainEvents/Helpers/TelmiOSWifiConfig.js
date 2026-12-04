// Wi-Fi settings of a Telmi OS console (fork mrgnsrl), written on its SD card by Telmi Sync:
// Saves/wifi.conf (wpa_supplicant), Saves/.remoteToken (access code), Saves/.remoteName (console name).

const
  // wpa_supplicant quoted strings cannot hold a double quote or a line break.
  isValidSsid = (ssid) => typeof ssid === 'string' && ssid.length > 0 && ssid.length <= 32 && !/["\r\n]/.test(ssid),
  isValidPassword = (psk) => psk === '' || (typeof psk === 'string' && psk.length >= 8 && psk.length <= 63 && !/["\r\n]/.test(psk)),
  isValidToken = (token) => /^\d{6}$/.test(String(token)),

  buildWifiConf = (ssid, psk) => [
    'ctrl_interface=/var/run/wpa_supplicant',
    'update_config=1',
    'network={',
    '    ssid="' + ssid + '"',
    psk === '' ? '    key_mgmt=NONE' : '    psk="' + psk + '"',
    '}',
    ''
  ].join('\n'),

  parseWifiConf = (content) => {
    const
      ssid = /^\s*ssid="([^"]*)"/m.exec(content || ''),
      psk = /^\s*psk="([^"]*)"/m.exec(content || '')
    return {ssid: ssid ? ssid[1] : '', psk: psk ? psk[1] : ''}
  },

  generateToken = () => String(Math.floor(Math.random() * 1000000)).padStart(6, '0')

export {isValidSsid, isValidPassword, isValidToken, buildWifiConf, parseWifiConf, generateToken}
