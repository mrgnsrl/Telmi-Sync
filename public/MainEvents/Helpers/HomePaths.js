import * as path from 'path'
import * as fs from 'fs'
import {createPathDirectories, rmDirectory} from './Files.js'
import {getShortPath} from './Paths.js'
import {writeJson} from './JsonFiles.js'

// The library (stories, music, and the temporary files of the builds) can live elsewhere, e.g. on an external disk:
// ~/.telmi/library.json = {"path": "/Volumes/Disque/Telmi"}. Read again when it changes (main and utility
// processes see the same place). If that folder is not there (disk unplugged), the default library is used.
const LIBRARY_FILE = 'library.json'

function homePaths(homeLongPath) {
  const
    homePath = getShortPath(homeLongPath),
    DEFAULT_ROOT = path.join(homePath, '.telmi'),
    STORES_PATH = path.join(homePath, '.telmi', 'stores'),
    BIN_PATH = path.join(homePath, '.telmi', 'bin'),
    PARAMETERS_PATH = path.join(homePath, '.telmi', 'parameters'),
    libraryFile = path.join(DEFAULT_ROOT, LIBRARY_FILE)

  let cache = {mtime: -1, configured: null, tmp: null}
  const
    readConfig = () => {
      try {
        const mtime = fs.statSync(libraryFile).mtimeMs
        if (mtime !== cache.mtime) {
          const data = JSON.parse(fs.readFileSync(libraryFile).toString('utf8'))
          cache = {
            mtime,
            configured: typeof data.path === 'string' && data.path !== '' ? data.path : null,
            tmp: typeof data.tmpPath === 'string' && data.tmpPath !== '' ? data.tmpPath : null
          }
        }
      } catch (e) {
        cache = {mtime: -1, configured: null, tmp: null}
      }
      return cache
    },
    writeConfig = (changes) => {
      const current = readConfig(), next = {path: current.configured, tmpPath: current.tmp, ...changes}
      fs.mkdirSync(DEFAULT_ROOT, {recursive: true})
      if (!next.path && !next.tmpPath) {
        fs.rmSync(libraryFile, {force: true})
      } else {
        writeJson(libraryFile, {...(next.path ? {path: next.path} : {}), ...(next.tmpPath ? {tmpPath: next.tmpPath} : {})})
      }
      cache = {mtime: -1, configured: null, tmp: null}
    },
    configuredRoot = () => readConfig().configured,
    // temporary files of the downloads and builds: their own folder if chosen (and there), else in the library
    tmpRoot = () => {
      const tmp = readConfig().tmp
      return tmp !== null && fs.existsSync(tmp) ? tmp : path.join(libraryRoot(), 'tmp')
    },
    libraryRoot = () => {
      const configured = configuredRoot()
      return configured !== null && fs.existsSync(configured) ? configured : DEFAULT_ROOT
    },
    TMP = () => tmpRoot(),
    STORIES = () => path.join(libraryRoot(), 'stories'),
    MUSIC = () => path.join(libraryRoot(), 'music')

  return {
    // {current, default, configured, missing}: where the library is, and whether the chosen folder is missing
    getLibraryLocation: () => {
      const {configured, tmp} = readConfig()
      return {
        current: libraryRoot(), default: DEFAULT_ROOT, configured, missing: configured !== null && !fs.existsSync(configured),
        tmpCurrent: tmpRoot(), tmpConfigured: tmp, tmpMissing: tmp !== null && !fs.existsSync(tmp)
      }
    },

    setLibraryLocation: (root) => {
      writeConfig({path: root === null || root === DEFAULT_ROOT ? null : root})
      createPathDirectories(STORIES())
      createPathDirectories(MUSIC())
    },

    // null: back in the library
    setTmpLocation: (tmp) => {
      writeConfig({tmpPath: tmp})
      createPathDirectories(TMP())
    },

    initAppPaths: () => {
      createPathDirectories(STORIES())
      createPathDirectories(MUSIC())
    },

    initTmpPath: (dirName) => {
      const dirPath = path.join(TMP(), dirName)
      rmDirectory(dirPath)
      createPathDirectories(dirPath)
      return dirPath
    },

    getTmpPath: (dirName) => {
      return dirName === undefined ? TMP() : path.join(TMP(), dirName)
    },

    getStoriesPath: (dirStory) => {
      return dirStory === undefined ? STORIES() : path.join(STORIES(), dirStory)
    },

    getMusicPath: (fileAudio) => {
      return fileAudio === undefined ? MUSIC() : path.join(MUSIC(), fileAudio)
    },

    getBinPath: (filePath) => {
      createPathDirectories(BIN_PATH)
      return filePath === undefined ? BIN_PATH : path.join(BIN_PATH, filePath)
    },

    getStoresPath: (filePath) => {
      createPathDirectories(STORES_PATH)
      return filePath === undefined ? STORES_PATH : path.join(STORES_PATH, filePath)
    },

    getParametersPath: (filePath) => {
      createPathDirectories(PARAMETERS_PATH)
      return filePath === undefined ? PARAMETERS_PATH : path.join(PARAMETERS_PATH, filePath)
    }
  }
}

export default homePaths
