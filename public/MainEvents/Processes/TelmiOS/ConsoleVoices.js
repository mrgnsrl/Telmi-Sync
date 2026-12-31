import {fail} from '../Helpers/ProcessGuard.js'
import fs from 'fs'
import path from 'path'
import {piperTTS} from '../BinFiles/PiperTTSCommand.js'
import {convertAudioToMp3} from '../BinFiles/FFmpegCommand.js'
import {getTelmiSyncParams} from '../Helpers/TelmiSyncParams.js'
import {getStoresPath, initTmpPath} from '../Helpers/AppPaths.js'
import {VOICES_VERSION, voiceTexts} from '../../Helpers/ConsoleVoicesTexts.js'

// Generates the spoken messages of the consoles (battery, favorites, menu cards) with the Piper voice of Telmi Sync.
const main = async () => {
  const
    tmp = initTmpPath('console-voices'),
    dst = getStoresPath('console-voices'),
    params = getTelmiSyncParams(),
    texts = voiceTexts(params.piper.voice),
    ids = Object.keys(texts),
    json = path.join(tmp, 'tts.json')

  process.stdout.write('*tts-converting*0*' + (ids.length + 1) + '*')
  fs.writeFileSync(json, ids.map((id) => JSON.stringify({text: texts[id], output_file: path.join(tmp, id + '.wav')})).join('\n'))
  await piperTTS(json, params.piper.voice, params.piper.speaker, true)
  fs.mkdirSync(dst, {recursive: true})
  for (let i = 0; i < ids.length; i++) {
    process.stdout.write('*converting-audio*' + (i + 1) + '*' + (ids.length + 1) + '*')
    await convertAudioToMp3(path.join(tmp, ids[i] + '.wav'), path.join(dst, ids[i] + '.mp3'), true, false)
  }
  fs.writeFileSync(path.join(dst, 'version.json'), JSON.stringify({version: VOICES_VERSION, voice: params.piper.voice}))
  process.stdout.write('success')
}

main().catch((e) => fail(e))
