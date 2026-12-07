import {fail} from '../Helpers/ProcessGuard.js'
import {wifiFailure} from '../../Helpers/ErrorMessages.js'
import * as path from 'path'
import {getProcessParams} from '../Helpers/ProcessParams.js'
import {initTmpPath} from '../Helpers/AppPaths.js'
import {unpack} from '../BinFiles/7zipCommands.js'
import {downloadFile} from '../../Helpers/Request.js'
import {rmDirectory} from '../../Helpers/Files.js'
import {getLatestTelmiOSUpdate} from '../../Helpers/ForkReleases.js'
import {parseHost, sendTelmiOSUpdate} from '../../Helpers/TelmiRemote.js'

// Downloads the latest Telmi OS of the fork and sends it to a console over Wi-Fi.
async function main(host, token) {
  process.stdout.write('*initialize*0*1*')
  const parsed = parseHost(host)
  if (parsed === null) {
    return process.stderr.write('wifi-invalid-host')
  }

  let update
  try {
    update = await getLatestTelmiOSUpdate()
  } catch (e) {
    return process.stderr.write('telmios-update-not-found')
  }
  if (update === null) {
    return process.stderr.write('telmios-update-not-found')
  }

  const
    tmpDir = initTmpPath('wifi-update'),
    zipPath = await downloadFile(
      update.url,
      path.join(tmpDir, 'update.zip'),
      (current, total) => process.stdout.write('*downloading-files*' + current + '*' + total + '*')
    ),
    extractDir = path.join(tmpDir, 'extract')

  rmDirectory(extractDir)
  process.stdout.write('*zip-extract*0*1*')
  unpack(zipPath, extractDir, async (error) => {
    if (error) {
      return fail(error)
    }
    try {
      await sendTelmiOSUpdate(
        {...parsed, token, timeout: 60000},
        extractDir,
        (current, total) => process.stdout.write('*transferring-files*' + current + '*' + total + '*')
      )
      rmDirectory(tmpDir)
      process.stdout.write('success')
    } catch (e) {
      process.stderr.write(wifiFailure(e))
    }
  })
}

const _params_ = getProcessParams()

if (_params_.length < 2) {
  process.stderr.write('no-file')
} else {
  main(_params_[0], _params_[1])
}
