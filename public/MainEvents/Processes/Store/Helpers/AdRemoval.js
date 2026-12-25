import fs from 'fs'
import crypto from 'crypto'

// Removes the ads that podcast hosts insert while serving the file ("dynamic ad insertion").
//
// The host stitches pre-encoded MP3 pieces together: the episode itself, cut in a few parts, and ads chosen for
// each request. Two downloads of the same episode therefore share the episode's MP3 frames byte for byte, while
// the ads differ. The frames of the first file found again, in the same order, in the second file are kept; the
// long runs found only in the first file are ads and are dropped. No decoding, no re-encoding: fast and exact.
//
// Limits: an ad served identically in both downloads, or read by the host, stays (nothing tells it apart).
// Files that are not MP3, or re-encoded for each request (few frames in common), are left untouched.

const
  MIN_AD_SECONDS = 4,        // an unmatched run shorter than this is a seam between two pieces, not an ad
  MIN_MATCHED_RATIO = 0.5,   // below that, the two files are not the same stitched episode: nothing removed
  MAX_REMOVED_RATIO = 0.6,   // never remove more than that of an episode

  BITRATES = {
    // [version 1, version 2 / 2.5] x layer (I, II, III), kb/s
    1: {1: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
      2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
      3: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]},
    2: {1: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
      2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
      3: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]}
  },
  SAMPLE_RATES = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]},

  // Frame at offset i: {length, seconds} or null when there is no valid MPEG audio header there.
  frameAt = (buf, i) => {
    if (i + 4 > buf.length || buf[i] !== 0xFF || (buf[i + 1] & 0xE0) !== 0xE0) {
      return null
    }
    const
      version = (buf[i + 1] >> 3) & 3,   // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
      layerBits = (buf[i + 1] >> 1) & 3, // 3: layer I, 2: II, 1: III
      bitrateIndex = buf[i + 2] >> 4,
      rateIndex = (buf[i + 2] >> 2) & 3,
      padding = (buf[i + 2] >> 1) & 1
    if (version === 1 || layerBits === 0 || bitrateIndex === 0 || bitrateIndex === 15 || rateIndex === 3) {
      return null
    }
    const
      layer = 4 - layerBits,
      bitrate = BITRATES[version === 3 ? 1 : 2][layer][bitrateIndex] * 1000,
      rate = SAMPLE_RATES[version][rateIndex],
      samples = layer === 1 ? 384 : (layer === 3 && version !== 3 ? 576 : 1152),
      length = layer === 1
        ? (Math.floor(12 * bitrate / rate) + padding) * 4
        : Math.floor((samples / 8) * bitrate / rate) + padding
    return length > 4 ? {length, seconds: samples / rate} : null
  },

  // MPEG audio frames of a file (tags skipped): offsets, lengths, durations and a hash of each frame.
  readFrames = (buf) => {
    let i = 0
    if (buf.length > 10 && buf.toString('latin1', 0, 3) === 'ID3') {
      i = 10 + ((buf[6] & 0x7F) << 21 | (buf[7] & 0x7F) << 14 | (buf[8] & 0x7F) << 7 | (buf[9] & 0x7F)) + ((buf[5] & 0x10) ? 10 : 0)
    }
    const frames = []
    while (i + 4 <= buf.length) {
      const f = frameAt(buf, i)
      // a header counts when the next frame starts right after it (or the file ends): no false sync in the data
      if (f !== null && (i + f.length === buf.length || i + f.length + 4 > buf.length || frameAt(buf, i + f.length) !== null)) {
        if (i + f.length > buf.length) {
          break
        }
        frames.push({
          offset: i,
          length: f.length,
          seconds: f.seconds,
          hash: crypto.createHash('md5').update(buf.subarray(i, i + f.length)).digest('base64')
        })
        i += f.length
      } else {
        i++
      }
    }
    return frames
  },

  // Longest increasing subsequence of the second members of [a, b] pairs already sorted on a.
  increasingChain = (pairs) => {
    const tails = [], previous = new Array(pairs.length)
    pairs.forEach(([, b], k) => {
      let lo = 0, hi = tails.length
      while (lo < hi) {
        const mid = (lo + hi) >> 1
        if (pairs[tails[mid]][1] < b) {
          lo = mid + 1
        } else {
          hi = mid
        }
      }
      previous[k] = lo > 0 ? tails[lo - 1] : -1
      tails[lo] = k
    })
    const chain = []
    for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = previous[k]) {
      chain.push(pairs[k])
    }
    return chain.reverse()
  },

  // Which frames of a are also in b, in the same order: anchors on frames found once in each file, then grown
  // frame by frame around them (silence frames, repeated many times, are matched that way).
  matchFrames = (a, b) => {
    const count = (list) => list.reduce((m, f, k) => m.set(f.hash, m.has(f.hash) ? -1 : k), new Map())
    const inA = count(a), inB = count(b), pairs = []
    inA.forEach((ka, hash) => {
      const kb = inB.get(hash)
      if (ka >= 0 && kb !== undefined && kb >= 0) {
        pairs.push([ka, kb])
      }
    })
    pairs.sort((x, y) => x[0] - y[0])
    const matched = new Uint8Array(a.length)
    increasingChain(pairs).forEach(([ka, kb]) => {
      for (let d = 0; ka + d < a.length && kb + d < b.length && !matched[ka + d] && a[ka + d].hash === b[kb + d].hash; d++) {
        matched[ka + d] = 1
      }
      for (let d = 1; ka - d >= 0 && kb - d >= 0 && !matched[ka - d] && a[ka - d].hash === b[kb - d].hash; d++) {
        matched[ka - d] = 1
      }
    })
    return matched
  },

  // Runs of frames of a absent from b long enough to be ads: [{from, to, seconds}] (to excluded)
  adRuns = (a, matched) => {
    const runs = []
    let k = 0
    while (k < a.length) {
      if (matched[k]) {
        k++
        continue
      }
      let end = k, seconds = 0
      while (end < a.length && !matched[end]) {
        seconds += a[end].seconds
        end++
      }
      if (seconds >= MIN_AD_SECONDS) {
        runs.push({from: k, to: end, seconds})
      }
      k = end
    }
    return runs
  },

  // Compares two downloads of an episode. Returns {keep: frames of a to keep, removed: [seconds], total: seconds}
  // or null when nothing can (or should) be removed.
  compareDownloads = (bufA, bufB) => {
    const a = readFrames(bufA), b = readFrames(bufB)
    if (a.length < 100 || b.length < 100) {
      return null // not MP3 (AAC, Ogg...) or almost empty
    }
    const matched = matchFrames(a, b)
    const total = a.reduce((s, f) => s + f.seconds, 0)
    const matchedSeconds = a.reduce((s, f, k) => s + (matched[k] ? f.seconds : 0), 0)
    if (matchedSeconds < total * MIN_MATCHED_RATIO) {
      return null // re-encoded for each request, or another file: not comparable
    }
    const runs = adRuns(a, matched)
    const removed = runs.reduce((s, r) => s + r.seconds, 0)
    if (!runs.length || removed > total * MAX_REMOVED_RATIO) {
      return null
    }
    const drop = new Uint8Array(a.length)
    runs.forEach((r) => drop.fill(1, r.from, r.to))
    return {keep: a.filter((f, k) => !drop[k]), removed: runs.map((r) => Math.round(r.seconds)), total}
  },

  writeFrames = (buf, frames, dst) => {
    const out = Buffer.allocUnsafe(frames.reduce((s, f) => s + f.length, 0))
    let p = 0
    frames.forEach((f) => {
      buf.copy(out, p, f.offset, f.offset + f.length)
      p += f.length
    })
    fs.writeFileSync(dst, out)
  },

  // file: first download of the episode. download(dst) fetches it once more. The file is replaced by the episode
  // without its ads when some are found. Resolves with the seconds removed per ad ([] when nothing removed).
  removeAds = async (file, download) => {
    const second = file + '.second'
    try {
      const bufA = fs.readFileSync(file)
      if (readFrames(bufA.subarray(0, Math.min(bufA.length, 262144))).length < 5) {
        return [] // not MP3: no second download for nothing
      }
      await download(second)
      const result = compareDownloads(bufA, fs.readFileSync(second))
      if (result === null) {
        return []
      }
      writeFrames(bufA, result.keep, file)
      return result.removed
    } finally {
      fs.rmSync(second, {force: true})
    }
  }

export {removeAds, compareDownloads, readFrames}
