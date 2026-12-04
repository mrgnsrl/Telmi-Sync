import test from 'node:test'
import assert from 'node:assert/strict'
import {buildWifiConf, parseWifiConf, isValidPassword, isValidSsid, isValidToken, generateToken} from '../public/MainEvents/Helpers/TelmiOSWifiConfig.js'

test('wifi.conf round trip and validation', () => {
  const conf = buildWifiConf('Maison 2.4', 'motdepasse')
  assert.match(conf, /ssid="Maison 2.4"/)
  assert.deepEqual(parseWifiConf(conf), {ssid: 'Maison 2.4', psk: 'motdepasse'})
  assert.match(buildWifiConf('Open', ''), /key_mgmt=NONE/)
  assert.equal(isValidPassword('court'), false)
  assert.equal(isValidPassword('avec"guillemet'), false)
  assert.equal(isValidSsid(''), false)
  assert.equal(isValidToken('012345'), true)
  assert.equal(isValidToken('12a456'), false)
  assert.equal(isValidToken(generateToken()), true)
})
