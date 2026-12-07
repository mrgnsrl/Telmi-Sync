import * as path from 'path'
import * as fs from 'fs'
import {convertImageToPng} from '../../BinFiles/FFmpegCommand.js'
import {findFile} from '../../../Helpers/Files.js'
import {runConcurrentPool} from '../../Helpers/ConcurrencyPool.js'
import {getExtraResourcesPath} from '../../Helpers/AppPaths.js'

const
  isImageFile = (fileName) => {
    const ext = path.extname(fileName).toLowerCase()
    return ext === '.png' || ext === '.bmp' || ext === '.gif' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' || ext === '.avif'
  },
  // last resort for a picture that could not be converted: the story stays readable with a neutral picture
  copyDefaultImage = (fileName, dst) => {
    try {
      fs.copyFileSync(path.join(getExtraResourcesPath(), 'assets', 'images', fileName), dst)
    } catch (e) {
      // nothing better to do
    }
  },
  findImage = (dir, fileName) => findFile(dir, fileName, ['.bmp', '.jpg', '.jpeg', '.gif', '.png', '.avif', '.webp']),
  convertMusicImage = async (fromPath, toPath, textToWrite, pageNumber) => {
    await convertImageToPng(fromPath, toPath, 256, 256, textToWrite, pageNumber)
  },
  convertCoverImage = async (fromPath, toPath, textToWrite, pageNumber) => {
    await convertImageToPng(fromPath, toPath, 512, 512, textToWrite, pageNumber)
  },
  convertStoryImage = async (fromPath, toPath, textToWrite, pageNumber) => {
    await convertImageToPng(fromPath, toPath, 640, 480, textToWrite, pageNumber)
  },
  convertInventoryImage = async (fromPath, toPath, textToWrite, pageNumber) => {
    await convertImageToPng(fromPath, toPath, 128, 128, textToWrite, pageNumber)
  },
  convertStoryImages = (srcImages, dstImages, textsToWrite, pagesNumbering, index, length, onEnd) => {
    const failures = []
    if (!srcImages.length) {
      onEnd(index, failures)
      return
    }

    runConcurrentPool(
      (callback) => {
        if (!srcImages.length) {
          return false
        }

        const
          srcImage = srcImages.shift(),
          dstImage = dstImages.shift(),
          textToWrite = Array.isArray(textsToWrite) ? textsToWrite.shift() : undefined,
          pageNumber = Array.isArray(pagesNumbering) ? pagesNumbering.shift() : undefined

        process.stdout.write('*converting-images*' + (index++) + '*' + length + '*')

        // a picture that cannot be converted must not stop the whole story: tried again without the text drawn on it,
        // then reported to onEnd (an uncaught rejection here made the build fail with "unexpected-error")
        convertStoryImage(srcImage, dstImage, textToWrite, pageNumber)
          .catch((e) => typeof textToWrite === 'string' || typeof pageNumber === 'string'
            ? convertStoryImage(srcImage, dstImage)
            : Promise.reject(e))
          .catch((e) => {
            copyDefaultImage('story-default-title.png', dstImage)
            failures.push({src: srcImage, dst: dstImage, textToWrite, pageNumber, error: e && e.message ? e.message : String(e)})
          })
          .finally(callback)
        return true
      }
    ).finally(() => onEnd(index, failures))
  },
  convertInventoryImages = (srcImages, dstImages, index, length, onEnd) => {
    const failures = []
    if (!srcImages.length) {
      onEnd(index, failures)
      return
    }

    runConcurrentPool(
      (callback) => {
        if (!srcImages.length) {
          return false
        }

        const
          srcImage = srcImages.shift(),
          dstImage = dstImages.shift()

        process.stdout.write('*converting-images*' + (index++) + '*' + length + '*')

        convertInventoryImage(srcImage, dstImage)
          .catch((e) => {
            copyDefaultImage('unknow-item.png', dstImage)
            failures.push({src: srcImage, dst: dstImage, error: e && e.message ? e.message : String(e)})
          })
          .finally(callback)
        return true
      },
    ).finally(() => onEnd(index, failures))
  }

export {
  convertStoryImage,
  convertMusicImage,
  isImageFile,
  convertStoryImages,
  convertCoverImage,
  convertInventoryImage,
  convertInventoryImages,
  findImage
}
