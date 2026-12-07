// Free / libre catalogues of the "Musique libre" tab. Pure functions (URLs and parsing), tested with node:test.
//  - Internet Archive: Creative Commons and public domain albums (no key);
//  - Jamendo: Creative Commons tracks of independent artists (free client id, non-commercial use);
//  - Wikimedia Commons: public domain classical recordings, mostly by Musopen (no key);
//  - LibriVox: public domain audiobooks, followed like a podcast (their RSS feed) to make story packs.

const
  THEMES = {
    archive: {
      comptines: 'subject:(comptines OR comptine OR "chansons pour enfants" OR "chanson enfant" OR "children\'s songs" OR "nursery rhymes" OR "kids songs")',
      berceuses: 'subject:(berceuse OR berceuses OR lullaby OR lullabies)',
      chansons: 'subject:(enfants OR children OR kids) AND subject:(music OR musique OR chanson OR songs)'
    },
    jamendo: {
      comptines: {fuzzytags: 'children+kids'},
      berceuses: {fuzzytags: 'lullaby+lullabies+berceuse'},
      chansons: {fuzzytags: 'kids+children+happy', lang: 'fr'}
    },
    classical: {
      piano: 'piano', mozart: 'Mozart', bach: 'Bach', chopin: 'Chopin', debussy: 'Debussy', vivaldi: 'Vivaldi', beethoven: 'Beethoven'
    }
  },

  first = (v) => Array.isArray(v) ? v[0] : v,
  stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, '\'').trim(),
  licenseName = (url) => {
    const u = String(url || '').toLowerCase()
    if (u.includes('publicdomain') || u.includes('/zero/')) {
      return 'Domaine public'
    }
    const m = /licenses\/([a-z-]+)\/([\d.]+)/.exec(u)
    return m ? 'CC ' + m[1].toUpperCase() + ' ' + m[2] : (url ? 'Licence libre' : '')
  },

  // ---------------------------------------------------------------- Internet Archive
  archiveSearchUrl = (theme, query = '', page = 1) => {
    const q = [
      'mediatype:audio',
      '(licenseurl:*creativecommons.org* OR licenseurl:*publicdomain*)',
      THEMES.archive[theme] ? '(' + THEMES.archive[theme] + ')' : null,
      query.trim() ? '(' + query.trim() + ')' : null
    ].filter(Boolean).join(' AND ')
    return 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(q) +
      ['identifier', 'title', 'creator', 'licenseurl', 'downloads'].map((f) => '&fl[]=' + f).join('') +
      '&sort[]=' + encodeURIComponent('downloads desc') + '&rows=40&page=' + page + '&output=json'
  },
  archiveSearchToAlbums = (json) => (((json && json.response && json.response.docs) || []))
    .filter((d) => typeof d.identifier === 'string')
    .map((d) => ({
      kind: 'album',
      source: 'archive',
      id: d.identifier,
      title: stripHtml(first(d.title)) || d.identifier,
      artist: stripHtml(first(d.creator)) || 'Internet Archive',
      image: 'https://archive.org/services/img/' + encodeURIComponent(d.identifier),
      license: licenseName(first(d.licenseurl)),
      licenseUrl: first(d.licenseurl) || null,
      pageUrl: 'https://archive.org/details/' + encodeURIComponent(d.identifier)
    })),
  archiveMetadataUrl = (id) => 'https://archive.org/metadata/' + encodeURIComponent(id),
  // the MP3 of each track (one per track, in track order), at most 60
  archiveMetadataToTracks = (json, album) => {
    const files = ((json && json.files) || []).filter((f) => /\.mp3$/i.test(f.name || ''))
    const byBase = new Map()
    files.forEach((f) => {
      const base = f.name.replace(/(_vbr|_64kb|_128kb)?\.mp3$/i, '')
      const previous = byBase.get(base)
      // keep the original (or the best derivative) once per track
      if (previous === undefined || (f.source === 'original' && previous.source !== 'original')) {
        byBase.set(base, f)
      }
    })
    return [...byBase.values()]
      .map((f, i) => ({
        kind: 'track',
        source: 'archive',
        id: album.id + '/' + f.name,
        title: stripHtml(f.title) || f.name.replace(/\.mp3$/i, '').replace(/[_-]+/g, ' ').trim(),
        artist: stripHtml(f.creator || f.artist) || album.artist,
        album: stripHtml(f.album) || album.title,
        track: parseInt(String(f.track || '').split('/')[0], 10) || i + 1,
        duration: parseFloat(f.length) || null,
        image: album.image,
        audio: 'https://archive.org/download/' + encodeURIComponent(album.id) + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
        download: 'https://archive.org/download/' + encodeURIComponent(album.id) + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
        license: album.license,
        licenseUrl: album.licenseUrl,
        pageUrl: album.pageUrl
      }))
      .sort((a, b) => a.track - b.track)
      .slice(0, 60)
  },

  // ---------------------------------------------------------------- Jamendo
  jamendoSearchUrl = (clientId, theme, query = '', french = false) => {
    const t = THEMES.jamendo[theme] || {}
    return 'https://api.jamendo.com/v3.0/tracks/?client_id=' + encodeURIComponent(clientId) +
      '&format=json&limit=50&order=popularity_total&audiodlformat=mp32&imagesize=300&include=licenses' +
      (t.fuzzytags ? '&fuzzytags=' + t.fuzzytags : '') +
      (french || t.lang ? '&lang=fr' : '') +
      (query.trim() ? '&search=' + encodeURIComponent(query.trim()) : '')
  },
  jamendoToTracks = (json) => (((json && json.results) || []))
    // only the tracks their artist allows to download
    .filter((r) => r && r.audiodownload_allowed !== false && typeof r.audiodownload === 'string' && r.audiodownload !== '')
    .map((r) => ({
      kind: 'track',
      source: 'jamendo',
      id: 'jamendo-' + r.id,
      title: r.name || '',
      artist: r.artist_name || 'Jamendo',
      album: r.album_name || 'Jamendo',
      track: parseInt(r.position, 10) || 1,
      duration: r.duration || null,
      image: r.image || r.album_image || null,
      audio: r.audio || r.audiodownload,
      download: r.audiodownload,
      license: licenseName(r.license_ccurl),
      licenseUrl: r.license_ccurl || null,
      pageUrl: r.shareurl || null
    })),

  // ---------------------------------------------------------------- Wikimedia Commons (classical)
  classicalSearchUrl = (theme, query = '') => 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search&gsrnamespace=6&gsrlimit=50' +
    '&gsrsearch=' + encodeURIComponent(['Musopen', 'filetype:audio', THEMES.classical[theme] || '', query.trim()].filter(Boolean).join(' ')) +
    '&prop=imageinfo&iiprop=url|extmetadata|mime',
  classicalToTracks = (json) => Object.values((json && json.query && json.query.pages) || {})
    .filter((p) => p.imageinfo && p.imageinfo[0] && /^audio\//.test(p.imageinfo[0].mime || ''))
    .sort((a, b) => (a.index || 0) - (b.index || 0))
    .map((p) => {
      const
        info = p.imageinfo[0],
        md = info.extmetadata || {},
        name = String(p.title || '').replace(/^File:/, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' '),
        // "Frederic Chopin - mazurka no. 4 in a minor, op. 17": composer, then the piece
        dash = name.indexOf(' - ')
      return {
        kind: 'track',
        source: 'classical',
        id: 'commons-' + p.pageid,
        title: dash > 0 ? name.substring(dash + 3) : name,
        artist: dash > 0 ? name.substring(0, dash) : (stripHtml(md.Artist && md.Artist.value) || 'Musopen'),
        album: 'Classique libre',
        track: 1,
        duration: null,
        image: null,
        audio: info.url,
        download: info.url,
        license: stripHtml(md.LicenseShortName && md.LicenseShortName.value) || 'Domaine public',
        licenseUrl: (md.LicenseUrl && md.LicenseUrl.value) || null,
        pageUrl: info.descriptionurl || null
      }
    }),

  // ---------------------------------------------------------------- LibriVox
  LIBRIVOX_GENRES = ['Children\'s Fiction', 'Myths, Legends & Fairy Tales'],
  librivoxUrl = (genre, offset = 0) => 'https://librivox.org/api/feed/audiobooks/?format=json&extended=1&coverart=1&limit=1000&offset=' + offset +
    (genre ? '&genre=' + encodeURIComponent(genre) : ''),
  librivoxToBooks = (json, language = 'French') => (((json && json.books) || []))
    .filter((b) => b && b.language === language && typeof b.url_rss === 'string' && b.url_rss !== '')
    .map((b) => ({
      kind: 'book',
      source: 'librivox',
      id: 'librivox-' + b.id,
      title: stripHtml(b.title),
      artist: (b.authors || []).map((a) => [a.first_name, a.last_name].filter(Boolean).join(' ')).join(', '),
      image: b.coverart_thumbnail || b.coverart_jpg || null,
      description: stripHtml(b.description).slice(0, 400),
      duration: b.totaltime || null,
      rss: b.url_rss,
      license: 'Domaine public',
      pageUrl: b.url_librivox || null
    }))

export {
  THEMES, licenseName,
  archiveSearchUrl, archiveSearchToAlbums, archiveMetadataUrl, archiveMetadataToTracks,
  jamendoSearchUrl, jamendoToTracks,
  classicalSearchUrl, classicalToTracks,
  LIBRIVOX_GENRES, librivoxUrl, librivoxToBooks
}
