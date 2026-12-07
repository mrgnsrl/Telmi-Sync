import '../Helpers/ProcessGuard.js'
import {wifiFailure} from '../../Helpers/ErrorMessages.js'
import {getProcessParams} from '../Helpers/ProcessParams.js'
import {parseHost, transferStory} from '../../Helpers/TelmiRemote.js'

async function main(host, token, srcStoryPath) {
  process.stdout.write('*initialize*0*1*')
  const parsed = parseHost(host)
  if (parsed === null) {
    return process.stderr.write('wifi-invalid-host')
  }
  try {
    await transferStory(
      {...parsed, token},
      srcStoryPath,
      (current, total) => process.stdout.write('*transferring-files*' + current + '*' + total + '*')
    )
    process.stdout.write('success')
  } catch (e) {
    process.stderr.write(wifiFailure(e))
  }
}

const _params_ = getProcessParams()

if (_params_.length < 3) {
  process.stderr.write('no-file')
} else {
  main(_params_[0], _params_[1], _params_[2])
}
