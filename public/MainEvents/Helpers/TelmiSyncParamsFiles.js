import {readJson, writeJson} from './JsonFiles.js'

const
  saveTelmiSyncParamsContent = (parametersPath, params) => {
    writeJson(parametersPath, params)
  },
  getTelmiSyncParamsContent = (parametersPath) => {
    // unreadable (cut while written): kept aside and the defaults used, instead of every task failing
    const params = readJson(parametersPath, null)
    if (params !== null && typeof params === 'object') {
      return params
    }
    return {
      microphone: null,
      piper: {voice: 'fr_FR-beatrice', speaker: 0}
    }
  }

export {getTelmiSyncParamsContent, saveTelmiSyncParamsContent}