import test from 'node:test'
import assert from 'node:assert/strict'
import * as S from '../public/MainEvents/Helpers/FreeMusicSources.js'

test('licence names', () => {
  assert.equal(S.licenseName('https://creativecommons.org/licenses/by-sa/4.0/'), 'CC BY-SA 4.0')
  assert.equal(S.licenseName('http://creativecommons.org/publicdomain/zero/1.0/'), 'Domaine public')
})

test('Internet Archive: albums then one MP3 per track, in order', () => {
  const albums = S.archiveSearchToAlbums({response: {docs: [{identifier: 'kids-songs', title: 'Comptines', creator: ['Ana'], licenseurl: 'https://creativecommons.org/licenses/by/3.0/'}]}})
  assert.equal(albums[0].license, 'CC BY 3.0')
  const tracks = S.archiveMetadataToTracks({files: [
    {name: '02 Lune.mp3', source: 'derivative', title: 'La lune', track: '2'},
    {name: '01 Soleil.mp3', source: 'original', title: 'Le soleil', track: '1/2', length: '95.3'},
    {name: '01 Soleil_vbr.mp3', source: 'derivative'},
    {name: '01 Soleil.flac', source: 'original'}
  ]}, albums[0])
  assert.deepEqual(tracks.map((t) => t.title), ['Le soleil', 'La lune'])
  assert.equal(tracks[0].download, 'https://archive.org/download/kids-songs/01%20Soleil.mp3')
  assert.ok(S.archiveSearchUrl('berceuses', 'piano').includes('lullaby'))
})

test('Jamendo: only downloadable tracks', () => {
  const tracks = S.jamendoToTracks({results: [
    {id: 1, name: 'A', artist_name: 'X', audiodownload: 'https://d/1.mp3', audiodownload_allowed: true, license_ccurl: 'http://creativecommons.org/licenses/by-nc/3.0/'},
    {id: 2, name: 'B', artist_name: 'Y', audiodownload: '', audiodownload_allowed: false}
  ]})
  assert.deepEqual(tracks.map((t) => [t.title, t.license]), [['A', 'CC BY-NC 3.0']])
})

test('Wikimedia Commons: composer and piece from the file name', () => {
  const tracks = S.classicalToTracks({query: {pages: {9: {pageid: 9, index: 1, title: 'File:Frederic Chopin - mazurka no. 4 in a minor, op. 17.ogg',
    imageinfo: [{mime: 'audio/ogg', url: 'https://u/x.ogg', extmetadata: {LicenseShortName: {value: 'Public domain'}}}]}}}})
  assert.deepEqual([tracks[0].artist, tracks[0].title, tracks[0].license], ['Frederic Chopin', 'mazurka no. 4 in a minor, op. 17', 'Public domain'])
})

test('LibriVox: French books with their RSS feed', () => {
  const books = S.librivoxToBooks({books: [
    {id: 5, title: 'Contes de Perrault', language: 'French', url_rss: 'https://librivox.org/rss/5', authors: [{first_name: 'Charles', last_name: 'Perrault'}]},
    {id: 6, title: 'Grimm', language: 'English', url_rss: 'https://librivox.org/rss/6'}
  ]})
  assert.deepEqual(books.map((b) => [b.title, b.artist, b.rss]), [['Contes de Perrault', 'Charles Perrault', 'https://librivox.org/rss/5']])
})
