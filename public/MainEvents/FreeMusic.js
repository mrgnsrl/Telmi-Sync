import {ipcMain} from 'electron'
import {formatError} from './Helpers/ErrorMessages.js'
import * as fs from 'fs'
import * as path from 'path'
import runProcess from './Processes/RunProcess.js'
import {requestJson} from './Helpers/Request.js'
import {getTmpPath} from './Helpers/AppPaths.js'
import {getTelmiSyncParams} from './Helpers/TelmiSyncParams.js'
import {logger} from './Helpers/Logs.js'
import {
  archiveMetadataToTracks, archiveMetadataUrl, archiveSearchToAlbums, archiveSearchUrl,
  classicalSearchUrl, classicalToTracks, jamendoSearchUrl, jamendoToTracks,
  LIBRIVOX_GENRES, librivoxToBooks, librivoxUrl
} from './Helpers/FreeMusicSources.js'

const
  log = logger('free-music'),
  // Wikimedia asks every client to say who it is
  HEADERS = {'User-Agent': 'TelmiSync (https://github.com/mrgnsrl/Telmi-Sync)'},
  normalize = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

// "Musique libre" tab: free / libre catalogues, tracks downloaded into the music library, LibriVox books followed
// like podcasts (their RSS feed) to become story packs.
function mainEventFreeMusic(mainWindow) {
  let librivoxCache = {books: null, at: 0}
  const librivoxBooks = async () => {
    if (librivoxCache.books !== null && Date.now() - librivoxCache.at < 24 * 3600000) {
      return librivoxCache.books
    }
    const lists = await Promise.all(LIBRIVOX_GENRES.map((g) => requestJson(librivoxUrl(g), HEADERS).then((j) => librivoxToBooks(j)).catch(() => [])))
    let books = lists.flat()
    if (!books.length) {
      // genre filter not understood: the whole catalogue, French books only
      for (let offset = 0; offset < 4000 && books.length < 600; offset += 1000) {
        const page = await requestJson(librivoxUrl(null, offset), HEADERS).catch(() => null)
        if (page === null || !page.books || !page.books.length) {
          break
        }
        books = [...books, ...librivoxToBooks(page)]
      }
    }
    const unique = [...new Map(books.map((b) => [b.id, b])).values()]
    librivoxCache = {books: unique, at: Date.now()}
    return unique
  }

  ipcMain.on('free-music-search', async (event, key, source, theme, query, french) => {
    try {
      let items
      if (source === 'archive') {
        items = archiveSearchToAlbums(await requestJson(archiveSearchUrl(theme, query || ''), HEADERS))
      } else if (source === 'jamendo') {
        const clientId = String(getTelmiSyncParams().jamendoClientId || '').trim()
        if (clientId === '') {
          return mainWindow.webContents.send('free-music-results', key, [], 'free-music-jamendo-key-missing')
        }
        items = jamendoToTracks(await requestJson(jamendoSearchUrl(clientId, theme, query || '', french === true), HEADERS))
      } else if (source === 'classical') {
        items = classicalToTracks(await requestJson(classicalSearchUrl(theme, query || ''), HEADERS))
      } else {
        const q = normalize(query)
        items = (await librivoxBooks()).filter((b) => q === '' || normalize(b.title + ' ' + b.artist + ' ' + b.description).includes(q))
      }
      mainWindow.webContents.send('free-music-results', key, items, null)
    } catch (e) {
      log.warn('Search failed (' + source + '): ' + formatError(e))
      mainWindow.webContents.send('free-music-results', key, [], 'podcast-search-error')
    }
  })

  // tracks of an Internet Archive album
  ipcMain.on('free-music-album-get', async (event, album) => {
    try {
      const tracks = archiveMetadataToTracks(await requestJson(archiveMetadataUrl(album.id), HEADERS), album)
      mainWindow.webContents.send('free-music-album-data', album.id, tracks, null)
    } catch (e) {
      mainWindow.webContents.send('free-music-album-data', album.id, [], 'podcast-search-error')
    }
  })

  // tracks downloaded, converted for the console and added to the music library (with their cover)
  ipcMain.on('free-music-download', (event, tracks) => {
    const list = (tracks || []).filter((t) => t && typeof t.download === 'string')
    const jsonPath = path.join(getTmpPath(), 'free-music-' + Date.now() + '.json')
    fs.mkdirSync(path.dirname(jsonPath), {recursive: true})
    fs.writeFileSync(jsonPath, JSON.stringify(list))
    const title = list.length === 1 ? list[0].title : (list[0] ? list[0].album : '')
    mainWindow.webContents.send('free-music-download-task', title, 'initialize', 0, list.length)
    mainWindow.webContents.send('free-music-download-waiting', [])
    log.info('Adding ' + list.length + ' free track(s) to the music library: ' + title)
    runProcess(
      mainWindow,
      path.join('Music', 'FreeMusicDownload.js'),
      [jsonPath],
      () => {},
      (message, current, total) => mainWindow.webContents.send('free-music-download-task', title, message, current, total),
      (error) => mainWindow.webContents.send('free-music-download-error', title, error),
      () => {
        fs.rmSync(jsonPath, {force: true})
        mainWindow.webContents.send('free-music-download-task', '', '', 0, 0)
        ipcMain.emit('local-musics-get')
      }
    )
  })
}

export default mainEventFreeMusic
