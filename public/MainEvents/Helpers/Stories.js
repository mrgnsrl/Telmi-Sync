import * as fs from 'fs'
import * as path from 'path'
import {rmDirectory} from './Files.js'
import {stringNormalizeFileName, stringSlugify} from './Strings.js'

const
  generateDirNameStory = (title, uuid, age, category) => {
    return stringNormalizeFileName(category || '').substring(0, 32) + '_' +
      (age === undefined ? '' : (age < 10 ? '0' : '') + age).substring(0, 2) + '_' +
      stringNormalizeFileName(title).substring(0, 32) + '_' +
      stringSlugify(uuid).substring(0, 36)
  },

  findAgeInStoryName = (title) => {
    const a = title.match(/^([0-9]{1,2})\+](.*)/)
    if (a !== null) {
      return {age: parseInt(a[1], 10), title: a[2].trim()}
    }
    const b = title.match(/^\[([0-9]{1,2})\+](.*)/)
    if (b !== null) {
      return {age: parseInt(b[1], 10), title: b[2].trim()}
    }
    const c = title.match(/(.*)\[([0-9]{1,2})\+]$/)
    if (c !== null) {
      return {age: parseInt(c[2], 10), title: c[1].trim()}
    }
    return {title}
  },

  getMetadataStory = (metadata, image) => {
    return Object.assign(
      {
        title: metadata.title,
        uuid: metadata.uuid,
        image,
        version: metadata.version || 0
      },
      metadata.category ? {category: metadata.category} : null,
      metadata.description ? {description: metadata.description} : null,
      metadata.age !== undefined ? {age: metadata.age} : null,
    )
  },

  createMetadataFile = (pathFile, metadata, image) => {
    fs.writeFileSync(pathFile, JSON.stringify(getMetadataStory(metadata, image)))
  },

  isRecentlyModified = (dirPath) => {
    try {
      const newest = [dirPath, ...fs.readdirSync(dirPath).map((f) => path.join(dirPath, f))]
        .reduce((t, f) => Math.max(t, fs.statSync(f).mtimeMs), 0)
      return Date.now() - newest < 30 * 60000
    } catch (e) {
      return false
    }
  },

  readStoryMetadata = (storiesPath, directory) => {
    const
      storyPath = path.join(storiesPath, directory),
      nodesPath = path.join(storyPath, 'nodes.json'),
      mdPath = path.join(storyPath, 'metadata.json'),
      mp3Path = path.join(storyPath, 'title.mp3'),
      pngPath = path.join(storyPath, 'title.png'),
      audiosPath = path.join(storyPath, 'audios'),
      imagesPath = path.join(storyPath, 'images')

    if (
      !fs.existsSync(nodesPath) || !fs.existsSync(mdPath) || !fs.existsSync(mp3Path) ||
      !fs.existsSync(pngPath) || !fs.existsSync(audiosPath) || !fs.existsSync(imagesPath)
    ) {
      // a story being written (import, merge, studio, copy to the SD card) is incomplete for a while:
      // left alone and not reported; only an incomplete folder untouched for 30 minutes is removed
      if (isRecentlyModified(storyPath)) {
        return undefined
      }
      rmDirectory(storyPath)
      return null
    }

    try {
      const
        md = JSON.parse(fs.readFileSync(mdPath).toString('utf8')),
        storyDirName = generateDirNameStory(md.title, md.uuid, md.age, md.category)

      if (storyDirName.toLowerCase() !== directory.toLowerCase()) {
        const newStoryPath = path.join(storiesPath, storyDirName)
        rmDirectory(newStoryPath)
        fs.renameSync(storyPath, newStoryPath)
        directory = storyDirName
      }

      md.directory = directory
      md.path = path.join(storiesPath, directory)
      md.image = path.join(md.path, md.image)
      md.audio = path.join(md.path, 'title.mp3')
      md.version = md.version || 0
      return md
    } catch (e) {
      console.log('Error parsing story : ' + directory)
      console.log(e.toString())
      return null
    }
  },
  readStories = (storiesPath) => {
    if (!fs.existsSync(storiesPath)) {
      return {stories: [], error:[]}
    }
    // only story folders: not the files of macOS (.DS_Store was taken for a corrupted story, and deleted) nor the
    // hidden folders of a transfer or a move not finished (".name.partial", "name.moving")
    const list = fs.readdirSync(storiesPath, {withFileTypes: true})
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !e.name.endsWith('.moving'))
      .map((e) => e.name)
      .reduce(
        (acc, d) => {
          const md = readStoryMetadata(storiesPath, d)
          if (md === undefined) {
            return acc // being written: listed once complete
          }
          return md !== null ? {...acc, stories: [...acc.stories, md]} : {...acc, error: [...acc.error, d]}
        },
        {stories: [], error:[]}
      )
    // natural order, as on the console: "Saison 2" before "Saison 10"
    list.stories = list.stories.sort((md1, md2) => md1.directory.localeCompare(md2.directory, 'fr', {numeric: true}))
    return list
  }

export {generateDirNameStory, findAgeInStoryName, getMetadataStory, createMetadataFile, readStoryMetadata, readStories}
