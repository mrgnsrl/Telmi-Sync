import * as path from 'path'
import * as fs from 'fs'
import {getStoresPath} from './AppPaths.js'
import {buildWifiConf, generateToken, isValidPassword, isValidSsid, isValidToken, parseWifiConf} from './TelmiOSWifiConfig.js'
import {getClientId, newPairingKey} from './TelmiClient.js'
import {makeCredential} from './TelmiRemote.js'
import {copyVoicesToSd} from './ConsoleVoices.js'
import {getHolidays} from './SchoolHolidays.js'

const
  WIFI_KEYS = ['wifiSsid', 'wifiPassword', 'remoteToken', 'remoteName', 'debugLogs'],
  // Debug mode = presence of this file: Telmi OS then writes its logs in .tmp_update/logs
  getPathTelmiOsLoggingFlag = (drive) => path.join(drive, '.tmp_update', 'config', '.logging')

const
  getPathTelmiOsParameters = (drive) => {
    return path.join(drive, 'Saves/.parameters')
  },
  getPathTelmiOsFlashLogo = (drive) => {
    return path.join(drive, 'Saves/.flashLogo')
  },

  readTelmiOSParameters = (telmiDevice) => {
    telmiDevice.telmiOS.parameters = JSON.parse(fs.readFileSync(getPathTelmiOsParameters(telmiDevice.drive)).toString('utf8'))
    const pathFlashLogo = getPathTelmiOsFlashLogo(telmiDevice.drive)
    if(fs.existsSync(pathFlashLogo)) {
      telmiDevice.telmiOS.parameters.bootSplashscreen = fs.readFileSync(pathFlashLogo).toString('utf-8')
    } else {
      telmiDevice.telmiOS.parameters.bootSplashscreen = ''
    }
    // Wi-Fi of the console (fork mrgnsrl)
    const
      saves = path.join(telmiDevice.drive, 'Saves'),
      readText = (file) => fs.existsSync(path.join(saves, file)) ? fs.readFileSync(path.join(saves, file)).toString('utf8').trim() : '',
      wifi = parseWifiConf(readText('wifi.conf'))
    telmiDevice.telmiOS.parameters.wifiSsid = wifi.ssid
    telmiDevice.telmiOS.parameters.wifiPassword = wifi.psk
    telmiDevice.telmiOS.parameters.remoteToken = readText('.remoteToken')
    telmiDevice.telmiOS.parameters.remoteName = readText('.remoteName')
    telmiDevice.telmiOS.parameters.debugLogs = fs.existsSync(getPathTelmiOsLoggingFlag(telmiDevice.drive))
    // Wi-Fi start report of the last boot (script/wifi/wifi_start.sh), shown in the settings
    telmiDevice.telmiOS.wifiStatus = readText('.wifiStatus')
    const ip = /^ip: ([0-9.]+)$/m.exec(telmiDevice.telmiOS.wifiStatus)
    if (ip !== null && isValidToken(telmiDevice.telmiOS.parameters.remoteToken)) {
      rememberPendingConsole(telmiDevice.telmiOS.parameters.remoteName || 'Telmi', telmiDevice.telmiOS.parameters.remoteToken, ip[1])
    }
    return telmiDevice
  },

  /**
   * Writes the Wi-Fi network, access code and console name on the SD card. An empty network name
   * removes the Wi-Fi settings (Wi-Fi stays off). The code and name are also kept on the computer
   * so the console is added automatically when a Wi-Fi scan finds it.
   */
  saveTelmiOSWifi = (telmiDevice) => {
    const
      p = telmiDevice.telmiOS.parameters,
      saves = path.join(telmiDevice.drive, 'Saves'),
      ssid = String(p.wifiSsid || '').trim(),
      psk = String(p.wifiPassword || '')

    if (p.wifiSsid === undefined) {
      return
    }
    fs.mkdirSync(saves, {recursive: true})
    if (ssid === '') {
      fs.rmSync(path.join(saves, 'wifi.conf'), {force: true})
      return
    }
    if (!isValidSsid(ssid) || !isValidPassword(psk)) {
      return
    }
    const
      token = isValidToken(p.remoteToken) ? String(p.remoteToken) : generateToken(),
      name = String(p.remoteName || '').trim().substring(0, 32) || 'Telmi'
    fs.writeFileSync(path.join(saves, 'wifi.conf'), buildWifiConf(ssid, psk))
    fs.writeFileSync(path.join(saves, '.remoteToken'), token + '\n')
    fs.writeFileSync(path.join(saves, '.remoteName'), name + '\n')
    p.remoteToken = token

    // pairing through the SD card: this Telmi Sync's key goes in Saves/.remoteKeys, nothing to type
    let credential = null
    try {
      const
        keysFile = path.join(saves, '.remoteKeys'),
        keys = fs.existsSync(keysFile) ? JSON.parse(fs.readFileSync(keysFile).toString('utf8')) : {},
        clientId = getClientId(),
        key = /^[0-9a-f]{64}$/.test(keys[clientId] || '') ? keys[clientId] : newPairingKey()
      fs.writeFileSync(keysFile, JSON.stringify({...keys, [clientId]: key}))
      credential = makeCredential(clientId, key)
    } catch (e) {
      credential = null // the 6-digit code still works
    }

    rememberPendingConsole(name, token, null, credential)
  },

  // Console set up from its SD card: its code (and last known IP) let a Wi-Fi scan add it automatically.
  rememberPendingConsole = (name, token, ip, credential = null) => {
    try {
      const
        file = getStoresPath('wifi-pending.json'),
        pending = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file).toString('utf8')).pending || [] : [],
        previous = pending.find((x) => x.name === name)
      fs.writeFileSync(file, JSON.stringify({
        pending: [...pending.filter((x) => x.name !== name), {
          name,
          token,
          ip: ip || (previous && previous.token === token ? previous.ip : null),
          credential: credential || (previous && previous.token === token ? previous.credential || null : null)
        }]
      }))
    } catch (e) {
      // the console can still be added by hand with its code
    }
  },

  saveTelmiOSParameters = (telmiDevice) => {
    const parameters = {...telmiDevice.telmiOS.parameters}
    delete parameters.bootSplashscreen
    WIFI_KEYS.forEach((k) => delete parameters[k])
    fs.writeFileSync(getPathTelmiOsParameters(telmiDevice.drive), JSON.stringify(parameters))
    if (typeof telmiDevice.telmiOS.parameters.debugLogs === 'boolean') {
      const flag = getPathTelmiOsLoggingFlag(telmiDevice.drive)
      if (telmiDevice.telmiOS.parameters.debugLogs) {
        fs.mkdirSync(path.dirname(flag), {recursive: true})
        fs.writeFileSync(flag, '')
      } else {
        fs.rmSync(flag, {force: true})
      }
    }
    saveTelmiOSWifi(telmiDevice)
    // spoken messages and school holidays of the chosen zone
    copyVoicesToSd(telmiDevice.drive)
    const zone = telmiDevice.telmiOS.parameters.holidaysZone
    if (typeof zone === 'string') {
      const holidaysFile = path.join(telmiDevice.drive, 'Saves', '.holidays')
      if (zone === '') {
        fs.rmSync(holidaysFile, {force: true})
      } else {
        getHolidays(zone)
          .then((ranges) => ranges !== null && fs.writeFileSync(holidaysFile, JSON.stringify(ranges)))
          .catch(() => {})
      }
    }
    if(telmiDevice.telmiOS.parameters.bootSplashscreen !== '') {
      fs.writeFileSync(getPathTelmiOsFlashLogo(telmiDevice.drive), telmiDevice.telmiOS.parameters.bootSplashscreen)
    }
  }

export {readTelmiOSParameters, saveTelmiOSParameters, saveTelmiOSWifi}
