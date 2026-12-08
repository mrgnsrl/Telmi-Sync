import {stripHtmlTags} from '../../../Helpers/Strings.js'

// Audio list (store pack, season pack) -> story nodes, with the pictures, audio files and texts to read aloud of
// each stage. Shared by StoreBuild.js (full build) and StoreRepair.js (pictures / metadata of a built pack).
const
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

export {audioListToFlatArray, getFirstAudioOfAudioList, filterAudioList, audioListToNodes}
