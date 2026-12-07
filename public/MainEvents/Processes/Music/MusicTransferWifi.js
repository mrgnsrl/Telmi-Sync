import '../Helpers/ProcessGuard.js'
import {wifiFailure} from '../../Helpers/ErrorMessages.js'
import {getProcessParams} from '../Helpers/ProcessParams.js'
import {parseHost, transferMusic} from '../../Helpers/TelmiRemote.js'

async function main(host, token, id, mp3Path, pngPath) {
  process.stdout.write('*initialize*0*1*')
  const parsed = parseHost(host)
  if (parsed === null) {
    return process.stderr.write('wifi-invalid-host')
  }
  try {
    process.stdout.write('*transferring-files*0*1*')
    await transferMusic({...parsed, token}, id, mp3Path, pngPath)
    process.stdout.write('success')
  } catch (e) {
    process.stderr.write(wifiFailure(e))
  }
}

const _params_ = getProcessParams()

if (_params_.length < 4) {
  process.stderr.write('no-file')
} else {
  main(_params_[0], _params_[1], _params_[2], _params_[3], _params_[4] || '')
}
