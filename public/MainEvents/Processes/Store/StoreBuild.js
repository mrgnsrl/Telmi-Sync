import {fail, tolerateRejections} from '../Helpers/ProcessGuard.js'
import fs from 'fs'
import path from 'path'
import {getProcessParams} from '../Helpers/ProcessParams.js'
import {convertCoverImage, convertStoryImage, convertStoryImages} from '../Import/Helpers/ImageFile.js'
import {convertAudios} from '../Import/Helpers/AudioFile.js'
import {getTelmiSyncParams} from '../Helpers/TelmiSyncParams.js'
import {getStoriesPath, getTmpPath, initTmpPath} from '../Helpers/AppPaths.js'
import {piperTTS} from '../BinFiles/PiperTTSCommand.js'
import {audioMeanVolume, convertAudioToMp3} from '../BinFiles/FFmpegCommand.js'
import {runConcurrentPool} from '../Helpers/ConcurrencyPool.js'
import {generateDirNameStory} from '../../Helpers/Stories.js'
import {createPathDirectories, rmDirectory} from '../../Helpers/Files.js'
import {downloadFile} from '../../Helpers/Request.js'
import {stripHtmlTags} from '../../Helpers/Strings.js'
import {logger} from '../../Helpers/Logs.js'
import {formatError} from '../../Helpers/ErrorMessages.js'

const log = logger('store-build')

// A rejected promise nobody caught is written in the journal only: on stderr it made the whole task fail
// ("unexpected-error") while the build carried on and would have succeeded (a single bad episode picture did it).
tolerateRejections()

// ...but a build that no longer moves is reported instead of waiting forever (no progress for 30 minutes)
const STALL_DELAY = 30 * 60 * 1000
let stallTimer = null
const armStallTimer = () => {
  clearTimeout(stallTimer)
  stallTimer = setTimeout(() => {
    fail('build-stalled')
  }, STALL_DELAY)
  stallTimer.unref()
}
const stdoutWrite = process.stdout.write.bind(process.stdout)
process.stdout.write = (chunk, ...args) => {
  armStallTimer()
  return stdoutWrite(chunk, ...args)
}

const
  // one folder per build process: a season pack and a store pack can be built at the same time
  tmpFolder = initTmpPath('store-builder-' + process.pid),

  convertTextToSpeech = (stringsTTS, index, length, callback) => {
    process.stdout.write('*tts-converting*' + (index++) + '*' + length + '*')
    const
      params = getTelmiSyncParams(),
      jsonPath = path.join(tmpFolder, 'tts.json'),
      txtToWav = stringsTTS.reduce((acc, txt, k) => ({...acc, [txt]: path.join(tmpFolder, k + '.wav')}), {}),
      jsonContent = stringsTTS.map((txt) => JSON.stringify({'text': txt, 'output_file': txtToWav[txt]}))

    fs.writeFileSync(jsonPath, jsonContent.join('\n'))

    piperTTS(jsonPath, params.piper.voice, params.piper.speaker)
      .then(() => callback(index, txtToWav))
      .catch((e) => fail(e))
  },

  downloadImage = (srcImages, dstImages, errorDownload, index, countFiles, callback, i) => {
    if (i >= srcImages.length) {
      return callback(index, dstImages, errorDownload)
    }

    process.stdout.write('*downloading-files*' + (index++) + '*' + countFiles + '*')

    if (dstImages[srcImages[i].image] !== undefined) {
      return downloadImage(srcImages, dstImages, errorDownload, index, countFiles, callback, i + 1)
    }

    const tmpPath = getTmpPath()
    if (srcImages[i].image.substring(0, tmpPath.length) === tmpPath) {
      return downloadImage(
        srcImages,
        {...dstImages, [srcImages[i].image]: srcImages[i].image},
        errorDownload,
        index,
        countFiles,
        callback,
        i + 1
      )
    }

    const dstImage = path.join(tmpFolder, Date.now().toString(36))

    downloadFile(srcImages[i].image, dstImage, () => {})
      .then(() => downloadImage(
        srcImages,
        {...dstImages, [srcImages[i].image]: dstImage},
        errorDownload,
        index,
        countFiles,
        callback,
        i + 1
      ))
      .catch((e) => {
        log.warn('picture not downloaded: ' + (srcImages[i].title || 'main picture') + ' — ' + formatError(e))
        return downloadImage(
        srcImages,
        dstImages,
        [...errorDownload, srcImages[i]],
        index,
        countFiles,
        callback,
        i + 1
      )})
  },

  downloadImages = (srcImages, index, countFiles, callback) => {
    downloadImage(srcImages, {}, [], index, countFiles, callback, 0)
  },

  // Episode pictures that could not be converted (webp, broken file, html page served instead of an image...)
  // got a neutral picture: the podcast cover is better, with the same episode number drawn on it.
  fixFailedImages = (failures, srcImagesMain) => {
    if (!Array.isArray(failures) || !failures.length) {
      return Promise.resolve()
    }
    log.warn(failures.length + ' picture(s) unreadable, podcast cover used instead: ' + formatError(failures[0].error))
    const sources = [...new Set(srcImagesMain)].filter((src) => typeof src === 'string' && !failures.some((f) => f.src === src))
    return failures.reduce(
      (p, f) => p.then(() => sources.reduce(
        (q, src) => q.catch(() => convertStoryImage(src, f.dst, f.textToWrite, f.pageNumber)
          .catch(() => convertStoryImage(src, f.dst))),
        Promise.reject(new Error('no source'))
      ).catch(() => null)),
      Promise.resolve()
    )
  },

  // cover.png: the podcast cover, else the main picture, else the default one
  convertCover = (srcImagesMain, dstPath) => {
    const dst = path.join(dstPath, 'cover.png')
    return [...new Set(srcImagesMain)].filter((src) => typeof src === 'string').reduce(
      (p, src) => p.catch(() => convertCoverImage(src, dst)),
      Promise.reject(new Error('no cover'))
    ).catch((e) => {
      log.warn('cover not converted, title picture used', e && e.message ? e.message : String(e))
      fs.copyFileSync(path.join(dstPath, 'title.png'), dst)
    })
  },

  // Same loudness for every episode without converting them again: Telmi OS applies audios/gains.json
  // ({"ss0.3.mp3": 4.5} in dB) while playing. Episodes already close to the target get no entry.
  LOUDNESS_TARGET = -19,
  writeGains = (dstFiles, dstPathAudio, index, countFiles) => new Promise((resolve) => {
    const queue = [...dstFiles], gains = {}
    runConcurrentPool((callback) => {
      if (!queue.length) {
        return false
      }
      const file = queue.shift()
      process.stdout.write('*converting-audio*' + index + '*' + countFiles + '*')
      audioMeanVolume(file)
        .then((mean) => {
          if (mean !== null && mean > -70) {
            const gain = Math.max(-10, Math.min(6, LOUDNESS_TARGET - mean))
            if (Math.abs(gain) >= 1.5) {
              gains[path.basename(file)] = Math.round(gain * 10) / 10
            }
          }
        })
        .finally(callback)
      return true
    }).finally(() => {
      if (Object.keys(gains).length) {
        fs.writeFileSync(path.join(dstPathAudio, 'gains.json'), JSON.stringify(gains))
      }
      resolve()
    })
  }),

  // Episodes are downloaded 4 at a time (podcast servers are slow per connection, not per client).
  DOWNLOADS_IN_PARALLEL = 4,
  downloadAudios = (srcAudios, index, countFiles, callback) => {
    const
      urls = [...new Set(srcAudios.map((a) => a.download))],
      byUrl = new Map(srcAudios.map((a) => [a.download, a])),
      dstAudios = {},
      errorDownload = [],
      reasons = []
    let next = 0, done = 0, n = 0
    if (!urls.length) {
      return callback(index, dstAudios, errorDownload)
    }
    const start = () => {
      if (next >= urls.length) {
        return
      }
      const url = urls[next++], dst = path.join(tmpFolder, 'dl-' + Date.now().toString(36) + '-' + (n++))
      // each episode is converted as soon as it is downloaded, and the original removed: the disk only ever holds
      // DOWNLOADS_IN_PARALLEL original files, not the whole season before conversion
      downloadFile(url, dst, () => {})
        .then(() => convertAudioToMp3(dst, dst + '.mp3', false, false))
        .then(() => {
          dstAudios[url] = dst + '.mp3'
        })
        .catch((e) => {
          const episode = byUrl.get(url), reason = formatError(e)
          log.warn('episode not downloaded or converted: ' + (episode.title || url) + ' — ' + reason)
          errorDownload.push(episode) // same object: filterAudioList removes it by identity
          reasons.push(reason)
        })
        .finally(() => {
          fs.rmSync(dst, {force: true})
        })
        .finally(() => {
          process.stdout.write('*downloading-files*' + (index++) + '*' + countFiles + '*')
          if (++done === urls.length) {
            index += srcAudios.length - urls.length // duplicates count as done
            return callback(index, dstAudios, errorDownload, reasons)
          }
          start()
        })
    }
    for (let k = 0; k < DOWNLOADS_IN_PARALLEL; k++) {
      start()
    }
  },

  audioListToFlatArray = (audioList) => audioList.audio.reduce(
    (acc, a) => {
      if (Array.isArray(a.audio)) {
        const child = audioListToFlatArray(a)
        return {
          audio: [...acc.audio, ...child.audio],
          categories: [...acc.categories, a]
        }
      }
      return {
        audio: [...acc.audio, a],
        categories: acc.categories
      }
    },
    {audio: [], categories: []}
  ),

  getFirstAudioOfAudioList = (audioList) => audioList.audio.reduce(
    (acc, a) => acc !== null ? acc : (Array.isArray(a.audio) ? getFirstAudioOfAudioList(a) : a),
    null
  ),

  filterAudioList = (audioList, arrayItemToFilter) => {
    const filteredAudioList = {
      ...audioList,
      audio: audioList.audio.reduce(
        (acc, a) => {
          if (arrayItemToFilter.includes(a)) {
            return acc
          }
          if (Array.isArray(a.audio)) {
            const nAL = filterAudioList(a, arrayItemToFilter)
            return nAL === null ? acc : [...acc, nAL]
          }
          return [...acc, a]
        },
        []
      )
    }

    const firstAudio = getFirstAudioOfAudioList(filteredAudioList)

    if (firstAudio === null) {
      return null
    }

    return {...filteredAudioList, image: firstAudio.image}
  },

  audioListToNodesAddFiles = (data, text, file) => {
    if (text === '') {
      return data
    }
    if (data[text] !== undefined) {
      return {...data, [text]: [...data[text], file]}
    }
    return {...data, [text]: [file]}
  },

  audioListToNodesFindHomeAction = (parentKey) => {
    const lastDot = parentKey.lastIndexOf('.')
    if (lastDot === -1) {
      return null
    }
    return {action: 'a' + parentKey.substring(0, lastDot), index: parseInt(parentKey.substring(lastDot + 1), 10)}
  },

  audioListToNodesFindNextAction = (key, parentLength) => {
    const lastDot = key.lastIndexOf('.')
    if (lastDot === -1) {
      return null
    }
    const index = parseInt(key.substring(lastDot + 1), 10) + 1
    if (index >= parentLength) {
      return audioListToNodesFindHomeAction(key.substring(0, lastDot))
    }
    return {action: 'a' + key.substring(0, lastDot), index}
  },

  audioListToNodes = (audioList, txtToAudio, imgToPath, audioToPath, parentKey) => {
    return audioList.audio.reduce(
      (acc, audio, k) => {
        const keyAudio = parentKey + '.' + k

        if (Array.isArray(audio.audio)) {
          const
            childNodes = audioListToNodes(audio, acc.txtToAudio, acc.imgToPath, acc.audioToPath, keyAudio),
            txtToAudio1 = audio.title === '' ? childNodes.txtToAudio : audioListToNodesAddFiles(
              childNodes.txtToAudio,
              audio.ttsTitle || audio.title, // ttsTitle: text read aloud when it differs from the title shown
              's' + keyAudio + '.mp3'
            ),
            txtToAudio2 = audio.question === '' ? txtToAudio1 : audioListToNodesAddFiles(
              txtToAudio1,
              audio.question,
              'q' + keyAudio + '.mp3'
            )
          return {
            stages: {
              ...acc.stages,
              ['s' + keyAudio]: {
                image: 's' + keyAudio + '.png',
                audio: audio.title !== '' ? 's' + keyAudio + '.mp3' : null,
                ok: {action: 'aq' + keyAudio, index: 0},
                home: audioListToNodesFindHomeAction(parentKey),
                control: {ok: true, home: true, autoplay: false}
              },
              ['q' + keyAudio]: {
                image: null,
                audio: audio.question !== '' ? 'q' + keyAudio + '.mp3' : null,
                ok: {action: 'a' + keyAudio, index: 0},
                home: {action: 'a' + parentKey, index: k},
                control: {ok: true, home: true, autoplay: true}
              },
              ...childNodes.stages,
            },
            actions: {
              ...acc.actions,
              ['aq' + keyAudio]: [{stage: 'q' + keyAudio}],
              ['a' + keyAudio]: audio.audio.map((a, k) => ({stage: 's' + keyAudio + '.' + k})),
              ...childNodes.actions,
            },
            notes: {
              ...acc.notes,
              ['s' + keyAudio]: {
                title: 's' + keyAudio,
                notes: audio.title,
              },
              ['q' + keyAudio]: {
                title: 'q' + keyAudio,
                notes: '',
              },
              ...childNodes.notes
            },
            txtToAudio: txtToAudio2,
            imgToPath: audioListToNodesAddFiles(
              childNodes.imgToPath,
              audio.image,
              {
                filename: 's' + keyAudio + '.png',
                number: (k + 1) + '/' + audioList.audio.length,
                title: audio.title || null
              }
            ),
            audioToPath: childNodes.audioToPath
          }
        }

        return {
          stages: {
            ...acc.stages,
            ['s' + keyAudio]: {
              image: 's' + keyAudio + '.png',
              audio: audio.title !== '' ? 's' + keyAudio + '.mp3' : null,
              ok: {action: 'a' + keyAudio, index: 0},
              home: audioListToNodesFindHomeAction(parentKey),
              control: {ok: true, home: true, autoplay: false}
            },
            ['ss' + keyAudio]: {
              image: null,
              audio: 'ss' + keyAudio + '.mp3',
              // autoNext (chapters of a story, episodes of a season): the next episode starts by itself
              ok: audioList.autoNext === true && k + 1 < audioList.audio.length
                ? {action: 'a' + parentKey + '.' + (k + 1), index: 0}
                : audioListToNodesFindNextAction(keyAudio, audioList.audio.length),
              home: {action: 'a' + parentKey, index: k},
              control: {ok: false, home: true, autoplay: true}
            }
          },
          actions: {
            ...acc.actions,
            ['a' + keyAudio]: [{stage: 'ss' + keyAudio}]
          },
          notes: {
            ...acc.notes,
            ['s' + keyAudio]: {
              title: 's' + keyAudio,
              notes: audio.title,
            },
            ['ss' + keyAudio]: {
              title: audio.title,
              notes: stripHtmlTags(audio.description),
            }
          },
          txtToAudio: audio.title === '' ? acc.txtToAudio : audioListToNodesAddFiles(acc.txtToAudio, audio.ttsTitle || audio.title, 's' + keyAudio + '.mp3'),
          imgToPath: audioListToNodesAddFiles(
            acc.imgToPath,
            audio.image,
            {
              filename: 's' + keyAudio + '.png',
              number: (k + 1) + '/' + audioList.audio.length,
              title: audio.title || null
            }
          ),
          audioToPath: audioListToNodesAddFiles(acc.audioToPath, audio.download, 'ss' + keyAudio + '.mp3')
        }
      },
      {
        stages: {},
        actions: {},
        notes: {},
        txtToAudio,
        imgToPath,
        audioToPath
      }
    )
  }

function main(jsonPath) {
  try {
    process.stdout.write('*story-saving*0*100*')
    const
      audioList = JSON.parse(fs.readFileSync(jsonPath).toString('utf-8')),
      metadata = {
        title: audioList.title,
        uuid: audioList.uuid || ('fffffd-' + Date.now().toString(16)),
        image: 'cover.png',
        category: audioList.category,
        description: audioList.description,
        version: audioList.version || 0,
        age: audioList.age,
        // packs of a same podcast are shown in one folder on the console
        ...(typeof audioList.series === 'string' && audioList.series !== '' ? {series: audioList.series} : {})
      },
      // pack name read aloud on the console (audioList.ttsTitle when it differs from the title shown)
      titleTts = audioList.ttsTitle || metadata.title,
      finalPath = getStoriesPath(generateDirNameStory(metadata.title, metadata.uuid, metadata.age, metadata.category)),
      // An update is built aside then swapped in, so a failed build keeps the previous pack.
      // built aside then moved into the stories folder when complete: a half-built pack never shows up there
      // (the list of stories took it for a corrupted story, and deleted it)
      dstPath = path.join(tmpFolder, 'pack'),
      dstPathImages = path.join(dstPath, 'images'),
      dstPathAudio = path.join(dstPath, 'audios'),
      flatAudioList = audioListToFlatArray(audioList),
      imagesMain = [{image: audioList.cover}, {image: audioList.image}],
      countFiles = imagesMain.length * 3 + flatAudioList.audio.length * 5 + flatAudioList.categories.length * 4 + 2

    rmDirectory(dstPath)
    createPathDirectories(dstPathAudio)
    createPathDirectories(dstPathImages)

    downloadImages(
      imagesMain,
      0,
      countFiles,
      (index, srcLocalImageMain) => {
        downloadImages(
          flatAudioList.audio,
          index,
          countFiles,
          (index, srcLocalImage, errorDownloadImage) => {

            // an episode whose picture could not be downloaded keeps the podcast cover (it was removed from the pack)
            const fallbackImage = Object.values(srcLocalImageMain)[0] || Object.values(srcLocalImage)[0]
            if (fallbackImage === undefined) {
              return fail('error-download-images', 'no picture could be downloaded (cover included)')
            }
            errorDownloadImage.forEach((v) => {
              srcLocalImage[v.image] = fallbackImage
            })

            const
              filteredAudioList = audioList,
              flatAudioList = audioListToFlatArray(filteredAudioList),
              srcImagesMain = imagesMain.map((v) => srcLocalImageMain[v.image] !== undefined ? srcLocalImageMain[v.image] : Object.values(srcLocalImage)[0])


            downloadAudios(
              flatAudioList.audio,
              index,
              countFiles,
              (index, srcLocalAudio, errorDownloadAudio, downloadReasons = []) => {

                if (!Object.values(srcLocalAudio).length) {
                  // the reason of the first episode says it all (no internet, server refusing, disk full...)
                  return fail('error-download-audio', downloadReasons[0] || 'no episode')
                }
                if (errorDownloadAudio.length) {
                  log.warn(errorDownloadAudio.length + ' episode(s) left out of ' + metadata.title)
                }

                if (errorDownloadAudio.length) {
                  metadata.description += '\n\nDOWNLOAD AUDIO ERROR :\n' + errorDownloadAudio.map((v) => v.title + ' : ' + v.download).join('\n')
                }

                const
                  audioList = errorDownloadAudio.length ? filterAudioList(filteredAudioList, errorDownloadAudio) : filteredAudioList,
                  audioListNodes = audioListToNodes(
                    audioList,
                    audioList.question === '' ? {} : {[audioList.question]: ['q0.mp3']},
                    {},
                    {},
                    '0'
                  ),

                  srcImages = Object.keys(audioListNodes.imgToPath).reduce(
                    (acc, srcImg) => {
                      const dst = audioListNodes.imgToPath[srcImg]
                      return {
                        srcPaths: [...acc.srcPaths, ...dst.map(() => srcLocalImage[srcImg])],
                        dstPaths: [...acc.dstPaths, ...dst.map((v) => path.join(dstPathImages, v.filename))],
                        titles: [...acc.titles, ...dst.map((v) => v.title)],
                        numbers: [...acc.numbers, ...dst.map((v) => v.number)]
                      }
                    },
                    {srcPaths: [], dstPaths: [], titles: [], numbers: []}
                  ),

                  ttsTexts = Object.keys(audioListNodes.txtToAudio),

                  nodes = {
                    startAction: {action: 'start', index: 0},
                    stages: {
                      q0: {
                        image: null,
                        audio: audioList.question === '' ? null : 'q0.mp3',
                        ok: {action: 'a0', index: 0},
                        home: null,
                        control: {ok: true, home: true, autoplay: true}
                      },
                      ...audioListNodes.stages
                    },
                    actions: {
                      start: [{stage: 'q0'}],
                      a0: audioList.audio.map((a, k) => ({stage: 's0.' + k})),
                      ...audioListNodes.actions
                    }
                  },
                  notes = {
                    q0: {title: 'question', notes: audioList.question},
                    ...audioListNodes.notes
                  }

                convertStoryImages(
                  [srcImagesMain[1], ...srcImages.srcPaths],
                  [path.join(dstPath, 'title.png'), ...srcImages.dstPaths],
                  audioList.titleImages ? [null, ...srcImages.titles] : null,
                  audioList.paginationImages ? [null, ...srcImages.numbers] : null,
                  index,
                  countFiles,
                  (index, imageFailures) => fixFailedImages(imageFailures, srcImagesMain).then(() => convertTextToSpeech(
                    [titleTts, ...ttsTexts],
                    index,
                    countFiles,
                    (index, txtToWave) => {
                      const
                        ttsAudio = ttsTexts.reduce(
                          (acc, text) => ({
                            srcTts: [...acc.srcTts, ...audioListNodes.txtToAudio[text].map(() => txtToWave[text])],
                            dstTts: [...acc.dstTts, ...audioListNodes.txtToAudio[text].map((v) => path.join(dstPathAudio, v))]
                          }),
                          {srcTts: [txtToWave[titleTts]], dstTts: [path.join(dstPath, 'title.mp3')]}
                        ),
                        storiesAudio = Object.keys(audioListNodes.audioToPath).reduce(
                          (acc, storyUrl) => ({
                            srcStories: [
                              ...acc.srcStories,
                              ...audioListNodes.audioToPath[storyUrl].map(() => srcLocalAudio[storyUrl])
                            ],
                            dstStories: [
                              ...acc.dstStories,
                              ...audioListNodes.audioToPath[storyUrl].map((v) => path.join(dstPathAudio, v))
                            ]
                          }),
                          {srcStories: [], dstStories: []}
                        ),
                        // episodes are already converted: moved into the pack (copied when used twice)
                        useCount = storiesAudio.srcStories.reduce((acc, src) => ({...acc, [src]: (acc[src] || 0) + 1}), {})
                      storiesAudio.srcStories.forEach((src, i) => {
                        const dst = storiesAudio.dstStories[i]
                        if (--useCount[src] === 0) {
                          try {
                            fs.renameSync(src, dst)
                            return
                          } catch (e) {
                            // other disk: copy
                          }
                        }
                        fs.copyFileSync(src, dst)
                      })

                      convertAudios(
                        ttsAudio.srcTts,
                        ttsAudio.dstTts,
                        index,
                        countFiles,
                        (index) => {
                          process.stdout.write('*converting-images*' + (index++) + '*' + countFiles + '*')
                          convertCover(srcImagesMain, dstPath)
                            .then(() => audioList.equalizeLoudness === true
                              ? writeGains(storiesAudio.dstStories, dstPathAudio, index, countFiles)
                              : null)
                            .then(() => {
                              process.stdout.write('*writing-metadata*' + index + '*' + countFiles + '*')
                              fs.writeFileSync(path.join(dstPath, 'nodes.json'), JSON.stringify(nodes))
                              fs.writeFileSync(path.join(dstPath, 'notes.json'), JSON.stringify(notes))
                              fs.writeFileSync(path.join(dstPath, 'metadata.json'), JSON.stringify(metadata))
                              rmDirectory(finalPath)
                              try {
                                fs.renameSync(dstPath, finalPath)
                              } catch (e) {
                                fs.cpSync(dstPath, finalPath, {recursive: true})
                              }
                              rmDirectory(tmpFolder)
                              process.stdout.write('success')
                            })
                            .catch((e) => fail(e, 'pack not written'))
                        },
                        false,
                        false
                      )
                    }
                  )).catch((e) => fail(e))
                )
              }
            )
          }
        )
      }
    )
  } catch (e) {
    fail(e)
  }
}

const _params_ = getProcessParams()

if (_params_.length === 0) {
  fail('no-file')
} else {
  main(_params_.shift())
}

