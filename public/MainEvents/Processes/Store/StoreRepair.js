import {fail} from '../Helpers/ProcessGuard.js'
import fs from 'fs'
import path from 'path'
import {getProcessParams} from '../Helpers/ProcessParams.js'
import {initTmpPath} from '../Helpers/AppPaths.js'
import {convertCoverImage, convertStoryImage} from '../Import/Helpers/ImageFile.js'
import {audioListToNodes} from './Helpers/AudioListNodes.js'
import {rmDirectory} from '../../Helpers/Files.js'
import {downloadFile} from '../../Helpers/Request.js'
import {logger} from '../../Helpers/Logs.js'
import {formatError} from '../../Helpers/ErrorMessages.js'
import {CURRENT_PACK_FORMAT} from '../../Helpers/PackFormat.js'
import {piperTTS} from '../BinFiles/PiperTTSCommand.js'
import {convertAudios} from '../Import/Helpers/AudioFile.js'
import {getTelmiSyncParams} from '../Helpers/TelmiSyncParams.js'

// Brings a pack built by an older version of Telmi Sync up to date (Helpers/PackFormat.js) without building it again:
// only the steps asked are redone ('images': pictures; 'metadata': age, season label, podcast; 'titles': episode
// titles shown and read aloud, short names of the season and the podcast), no episode is
// downloaded. The version is bumped and the files that really changed are listed in patch.json: a console that has
// the previous version only receives those files (Helpers/TelmiRemote.js, Stories/StoryTransfer.js).
//
// Parameter: a JSON file {packPath, audioList, steps, metadata: {age, seasonLabel, series}}

const
  log = logger('store-repair'),
  tmpFolder = initTmpPath('store-repair-' + process.pid),
  DOWNLOADS_IN_PARALLEL = 6,

  sameFile = (a, b) => {
    try {
      return fs.readFileSync(a).equals(fs.readFileSync(b))
    } catch (e) {
      return false
    }
  },

  // pictures of the pack as the current version builds them: [{url, rel, kind, text, page}]
  picturesOf = (audioList) => {
    const nodes = audioListToNodes(audioList, {}, {}, {}, '0')
    return [
      {url: audioList.image, rel: 'title.png', kind: 'story'},
      {url: audioList.cover || audioList.image, rel: 'cover.png', kind: 'cover'},
      ...Object.entries(nodes.imgToPath).flatMap(([url, list]) => list.map((v) => ({
        url,
        rel: path.join('images', v.filename),
        kind: 'story',
        text: audioList.titleImages ? v.title : undefined,
        page: audioList.paginationImages ? v.number : undefined
      })))
    ]
  },

  downloadAll = async (urls) => {
    const local = new Map(), queue = [...new Set(urls.filter((u) => typeof u === 'string' && u !== ''))]
    let n = 0, done = 0
    const worker = async () => {
      while (queue.length) {
        const url = queue.shift(), dst = path.join(tmpFolder, 'img-' + (n++))
        try {
          await downloadFile(url, dst, () => {})
          local.set(url, dst)
        } catch (e) {
          log.warn('picture not downloaded: ' + formatError(e))
        }
        process.stdout.write('*downloading-files*' + (++done) + '*' + (done + queue.length) + '*')
      }
    }
    await Promise.all(Array.from({length: DOWNLOADS_IN_PARALLEL}, worker))
    return local
  },

  repairImages = async (packPath, audioList) => {
    const pictures = picturesOf(audioList), changed = []
    const local = await downloadAll(pictures.map((p) => p.url))
    const fallback = local.get(audioList.cover) || local.get(audioList.image) || null
    fs.mkdirSync(path.join(tmpFolder, 'out', 'images'), {recursive: true})
    let k = 0
    for (const p of pictures) {
      process.stdout.write('*converting-images*' + (++k) + '*' + pictures.length + '*')
      const src = local.get(p.url) || fallback, out = path.join(tmpFolder, 'out', p.rel), dst = path.join(packPath, p.rel)
      if (src === null) {
        continue // nothing downloaded: the picture in place is kept
      }
      try {
        if (p.kind === 'cover') {
          await convertCoverImage(src, out)
        } else {
          await convertStoryImage(src, out, p.text, p.page).catch(() => convertStoryImage(src, out))
        }
      } catch (e) {
        continue // unreadable picture: the one in place is kept
      }
      if (!sameFile(out, dst)) {
        fs.mkdirSync(path.dirname(dst), {recursive: true})
        fs.copyFileSync(out, dst)
        changed.push(p.rel.split(path.sep).join('/'))
      }
    }
    return changed
  },

  readJson = (file, fallback) => {
    try {
      return JSON.parse(fs.readFileSync(file).toString('utf8'))
    } catch (e) {
      return fallback
    }
  },

  // texts read aloud by Piper into wav files: {text: wavPath}
  speak = async (texts) => {
    const params = getTelmiSyncParams(), jsonPath = path.join(tmpFolder, 'tts.json')
    const wav = Object.fromEntries(texts.map((t, k) => [t, path.join(tmpFolder, 'tts-' + k + '.wav')]))
    fs.writeFileSync(jsonPath, texts.map((t) => JSON.stringify({text: t, output_file: wav[t]})).join('\n'))
    await piperTTS(jsonPath, params.piper.voice, params.piper.speaker)
    return wav
  },

  toMp3 = (src, dst) => new Promise((resolve) => convertAudios([...src], [...dst], 0, src.length, resolve, false, false)),

  // Episode titles without the podcast name nor the season (shown on the console from notes.json, read aloud from
  // s<key>.mp3), and the short names read in the podcast folder (season.mp3, series.mp3). An episode is only
  // touched when audios/sources.json says its file is the same episode (a pack built without a failed episode has
  // its episodes shifted).
  repairTitles = async (packPath, audioList) => {
    const
      sources = readJson(path.join(packPath, 'audios', 'sources.json'), {}),
      notesPath = path.join(packPath, 'notes.json'),
      notes = readJson(notesPath, null),
      jobs = [], changed = []
    audioList.audio.forEach((audio, k) => {
      const key = '0.' + k
      if (Array.isArray(audio.audio) || sources['ss' + key + '.mp3'] !== audio.download || !audio.title) {
        return
      }
      if (fs.existsSync(path.join(packPath, 'audios', 's' + key + '.mp3'))) {
        jobs.push({text: audio.ttsTitle || audio.title, rel: path.join('audios', 's' + key + '.mp3')})
      }
      if (notes !== null && notes['s' + key] && notes['s' + key].title === 's' + key) {
        notes['s' + key].notes = audio.title
        if (notes['ss' + key]) {
          notes['ss' + key].title = audio.title
        }
      }
    })
    ;[['season.mp3', audioList.ttsSeason], ['series.mp3', audioList.ttsSeries]].forEach(([rel, text]) => {
      if (typeof text === 'string' && text.trim() !== '') {
        jobs.push({text, rel})
      }
    })
    if (jobs.length) {
      process.stdout.write('*tts-converting*0*1*')
      const wav = await speak([...new Set(jobs.map((j) => j.text))])
      fs.mkdirSync(path.join(tmpFolder, 'out', 'audios'), {recursive: true})
      await toMp3(jobs.map((j) => wav[j.text]), jobs.map((j) => path.join(tmpFolder, 'out', j.rel)))
      jobs.forEach((j) => {
        const out = path.join(tmpFolder, 'out', j.rel), dst = path.join(packPath, j.rel)
        if (fs.existsSync(out) && !sameFile(out, dst)) {
          fs.copyFileSync(out, dst)
          changed.push(j.rel.split(path.sep).join('/'))
        }
      })
    }
    if (notes !== null) {
      const text = JSON.stringify(notes)
      if (text !== fs.readFileSync(notesPath).toString('utf8')) {
        fs.writeFileSync(notesPath, text)
        changed.push('notes.json')
      }
    }
    return changed
  },

  main = async (jsonPath) => {
    const job = JSON.parse(fs.readFileSync(jsonPath).toString('utf8'))
    const metadataPath = path.join(job.packPath, 'metadata.json')
    const metadata = JSON.parse(fs.readFileSync(metadataPath).toString('utf8'))
    const oldVersion = metadata.version || 0
    const changed = []

    if (job.steps.includes('titles') && job.audioList) {
      changed.push(...await repairTitles(job.packPath, job.audioList))
    }
    // titles drawn on the pictures: drawn again without the podcast name
    if ((job.steps.includes('images') || (job.steps.includes('titles') && job.audioList && job.audioList.titleImages)) && job.audioList) {
      changed.push(...await repairImages(job.packPath, job.audioList))
      // titles drawn on the pictures or not: the console shows them itself only when they are not
      if (job.audioList.titleImages) {
        metadata.episodeTitlesOnImages = true
      } else {
        delete metadata.episodeTitlesOnImages
      }
    }
    if (job.steps.includes('metadata') && job.metadata) {
      if (job.metadata.age > 0) {
        metadata.age = job.metadata.age
      }
      if (typeof job.metadata.seasonLabel === 'string' && job.metadata.seasonLabel !== '') {
        metadata.seasonLabel = job.metadata.seasonLabel
      }
      if (typeof job.metadata.series === 'string' && job.metadata.series !== '') {
        metadata.series = job.metadata.series
      }
    }

    metadata.packFormat = CURRENT_PACK_FORMAT
    metadata.version = oldVersion + 1
    fs.writeFileSync(metadataPath, JSON.stringify(metadata))
    changed.push('metadata.json')

    // files to send to a console that has an older version (versions in between included)
    const patchPath = path.join(job.packPath, 'patch.json')
    let previous = null
    try {
      previous = JSON.parse(fs.readFileSync(patchPath).toString('utf8'))
    } catch (e) {
      previous = null
    }
    fs.writeFileSync(patchPath, JSON.stringify({
      fromVersion: previous && typeof previous.fromVersion === 'number' ? previous.fromVersion : oldVersion,
      files: [...new Set([...(previous && Array.isArray(previous.files) ? previous.files : []), ...changed])]
    }))

    log.info('pack updated without rebuilding (' + job.steps.join(', ') + '): ' + (changed.length - 1) + ' file(s) changed — ' + metadata.title)
    rmDirectory(tmpFolder)
    process.stdout.write('*' + (changed.length - 1) + '*0*1*success')
  }

const _params_ = getProcessParams()

if (_params_.length === 0) {
  fail('no-file')
} else {
  main(_params_[0]).catch((e) => fail(e))
}
