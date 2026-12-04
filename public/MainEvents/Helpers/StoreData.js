import {stripHtmlTags} from './Strings.js'

// Turns a store response (JSON store, or podcast RSS feed parsed by xml2js) into the data shown by Telmi Sync.
// Returns [] when the feed is unusable.
const
  findThumb = (v) => {
    if (typeof v.thumbs === 'object' && v.thumbs !== null) {
      return v.thumbs.medium
    }
    if (typeof v.smallThumbUrl === 'string') {
      return v.smallThumbUrl
    }
    return null
  },
  getFirstArrayElement = (arr) => Array.isArray(arr) && arr.length > 0 ? arr[0] : undefined,
  getItuneImageHref = (arr) => {
    if (!Array.isArray(arr)) {
      return null
    }
    return (arr.find((img) => img.$ !== undefined && img.$.href !== undefined) || {'$': {}}).$.href || null
  },

  parseStoreResponse = (response) => {
    if (response.rss !== undefined) {
      const
        channel = getFirstArrayElement(response.rss.channel)

      if (channel === undefined || channel.item === undefined || channel.item.length === 0) {
        return []
      }

      const
        copyright = getFirstArrayElement(channel.copyright) || '',
        imageUrl = getFirstArrayElement((getFirstArrayElement(channel.image) || {}).url) || getItuneImageHref(channel['itunes:image']) || getItuneImageHref(channel.item[0]['itunes:image'])

      if (imageUrl === undefined) {
        return []
      }

      return (
        {
          audioList: true,
          store: {
            title: getFirstArrayElement(channel.title) || 'Unknow title',
            copyright: copyright,
            description: stripHtmlTags(getFirstArrayElement(channel.description)) || '',
            cover: imageUrl
          },
          banner: {
            image: imageUrl,
            background: '#2e144b',
            link: getFirstArrayElement(channel.link)
          },
          data: channel.item.reduce(
            (acc, v) => {
              const episodeType = getFirstArrayElement(v['itunes:episodeType'])

              if (episodeType === 'trailer' || v.enclosure === undefined) {
                return acc
              }

              const downloadUrl = v.enclosure.find((encl) => encl.$.type.startsWith('audio/'))

              if (downloadUrl === undefined) {
                return acc
              }

              return [
                ...acc,
                {
                  title: getFirstArrayElement(v.title) || '',
                  age: 0,
                  category: getFirstArrayElement(v.category) || '',
                  description: getFirstArrayElement(v.description) || '',
                  image: getItuneImageHref(v['itunes:image']) || imageUrl,
                  download: downloadUrl.$.url,
                  download_count: 0,
                  author: getFirstArrayElement(v['itunes:author']) || getFirstArrayElement(v.author) || copyright,
                  voice: copyright,
                  designer: copyright,
                  publisher: copyright,
                  license: copyright,
                  awards: [],
                  created_at: getFirstArrayElement(v.pubDate) || '1970-01-01T00:00:00.000Z',
                  updated_at: getFirstArrayElement(v.pubDate) || '1970-01-01T00:00:00.000Z',
                  uuid: '',
                  version: 0,
                  guid: (() => {
                    const g = getFirstArrayElement(v.guid)
                    return typeof g === 'string' ? g : ((g && g._) || '')
                  })(),
                  season: getFirstArrayElement(v['itunes:season']) || null,
                  episode: getFirstArrayElement(v['itunes:episode']) || null,
                  episodeType: episodeType || 'full'
                }]
            },
            []
          )
        }
      )
    } else {
      return (
        {
          ...response,
          audioList: false,
          data: response.data.map((v) => ({
            title: v.title,
            age: v.age,
            category: v.category,
            description: v.description,
            image: findThumb(v),
            download: v.download || v.downloadUrl,
            download_count: v.download_count || 0,
            author: v.author || '',
            voice: v.voice || '',
            designer: v.designer || '',
            publisher: v.publisher || '',
            license: v.license || '',
            awards: v.awards || [],
            created_at: v.created_at || '1970-01-01T00:00:00.000Z',
            updated_at: v.updated_at || '1970-01-01T00:00:00.000Z',
            uuid: v.uuid || '',
            version: v.version || 0
          }))
        }
      )
    }
  }

export {parseStoreResponse}
