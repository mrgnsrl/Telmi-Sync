// Age written in a podcast title or description (no dependency: tested in test/PodcastAge.test.mjs)
const
  // smallest age written in a text, 1 to 14, or null
  ageFromText = (text) => {
    const t = String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    const patterns = [
      /\b(?:des|a partir de|from|ages?)\s*(\d{1,2})\s*(?:ans|years|yo|\+)/,
      /\b(\d{1,2})\s*(?:-|a|\/|to)\s*\d{1,2}\s*(?:ans|years)/,
      /\+\s*(\d{1,2})\s*ans/,
      /\b(\d{1,2})\s*\+\s*(?:ans)?/,
      /\b(\d{1,2})\s*ans\s*(?:et|and)\s*(?:plus|\+)/
    ]
    for (const p of patterns) {
      const m = t.match(p)
      if (m) {
        const age = parseInt(m[1], 10)
        if (age >= 1 && age <= 14) {
          return age
        }
      }
    }
    return null
  }

export {ageFromText}
