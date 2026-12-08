import * as fs from 'fs'
import * as path from 'path'

// Duplicates in the library: the same story twice (same id, or same title) or two packs sharing most of their
// episodes (an old manual season pack and the one built by the automatic download, a pack imported twice...).
// Episodes are recognised by their source address (sources.json, packs built since December 2026) or, for older
// packs, by the size of their audio files (two different episodes almost never have exactly the same size).

const
  MIN_EPISODE_BYTES = 300 * 1024, // smaller files are titles read aloud, the same in many packs

  normalizeTitle = (title) => String(title || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),

  // what is known about a pack on disk
  describePack = (story) => {
    const audios = path.join(story.path, 'audios')
    let files = [], urls = [], size = 0, mtime = 0
    try {
      files = fs.readdirSync(audios).filter((f) => f.endsWith('.mp3'))
    } catch (e) {
      files = []
    }
    const sizes = files.map((f) => {
      try {
        const st = fs.statSync(path.join(audios, f))
        size += st.size
        mtime = Math.max(mtime, st.mtimeMs)
        return st.size
      } catch (e) {
        return 0
      }
    })
    try {
      urls = Object.values(JSON.parse(fs.readFileSync(path.join(audios, 'sources.json')).toString('utf8')))
    } catch (e) {
      urls = []
    }
    return {
      story,
      size,
      mtime,
      urls: new Set(urls),
      sizes: new Set(sizes.filter((s) => s >= MIN_EPISODE_BYTES)),
      episodes: sizes.filter((s) => s >= MIN_EPISODE_BYTES).length
    }
  },

  overlap = (a, b) => {
    let n = 0
    a.forEach((x) => {
      if (b.has(x)) {
        n++
      }
    })
    return n
  },

  // reason two packs are duplicates, or null
  duplicateReason = (a, b) => {
    if (a.story.uuid && a.story.uuid === b.story.uuid) {
      return 'same-id'
    }
    const ta = normalizeTitle(a.story.title)
    if (ta !== '' && ta === normalizeTitle(b.story.title)) {
      return 'same-title'
    }
    const sharedUrls = overlap(a.urls, b.urls)
    if (sharedUrls >= 2 && sharedUrls >= 0.5 * Math.min(a.urls.size, b.urls.size)) {
      return 'same-episodes'
    }
    const sharedSizes = overlap(a.sizes, b.sizes)
    if (sharedSizes >= 3 && sharedSizes >= 0.6 * Math.min(a.sizes.size, b.sizes.size)) {
      return 'same-episodes'
    }
    return null
  },

  // [{reasons: [...], stories: [{title, path, uuid, size, mtime, episodes, keep}], wasted}], biggest waste first
  findDuplicates = (stories) => {
    const packs = stories.filter((s) => s && typeof s.path === 'string').map(describePack)
    const parent = packs.map((_, k) => k)
    const find = (k) => parent[k] === k ? k : (parent[k] = find(parent[k]))
    const reasons = new Map()
    for (let i = 0; i < packs.length; i++) {
      for (let j = i + 1; j < packs.length; j++) {
        const reason = duplicateReason(packs[i], packs[j])
        if (reason !== null) {
          const ri = find(i), rj = find(j)
          parent[ri] = rj
          reasons.set(i, [...(reasons.get(i) || []), reason])
          reasons.set(j, [...(reasons.get(j) || []), reason])
        }
      }
    }
    const groups = new Map()
    packs.forEach((p, k) => {
      if (reasons.has(k)) {
        const root = find(k)
        groups.set(root, [...(groups.get(root) || []), {p, reasons: reasons.get(k)}])
      }
    })
    return [...groups.values()].map((members) => {
      // the most recent one is kept, the others proposed for deletion
      const newest = members.reduce((a, b) => (b.p.mtime > a.p.mtime ? b : a))
      return {
        reasons: [...new Set(members.flatMap((m) => m.reasons))],
        stories: members.map((m) => ({
          title: m.p.story.title,
          path: m.p.story.path,
          uuid: m.p.story.uuid,
          size: m.p.size,
          mtime: m.p.mtime,
          episodes: m.p.episodes,
          keep: m === newest
        })),
        wasted: members.filter((m) => m !== newest).reduce((acc, m) => acc + m.p.size, 0)
      }
    }).sort((a, b) => b.wasted - a.wasted)
  }

export {findDuplicates, duplicateReason, normalizeTitle}
