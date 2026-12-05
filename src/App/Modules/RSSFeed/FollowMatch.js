// Is a podcast of a discovery list already followed? The same feed often comes with a slightly different address
// (http / https, www., trailing slash, letter case) in the Telmi selection, Apple Podcasts and the stores: compared
// without those, and by title as a last resort.
const
  normalizeUrl = (url) => String(url || '').trim().toLowerCase()
    .replace(/^[a-z]+:\/\//, '')
    .replace(/^www\./, '')
    .replace(/[/?#]+$/, ''),
  normalizeTitle = (title) => String(title || '').toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim(),

  // followed: [{store: {url, name}, title}] -> (url, title) => boolean
  makeFollowMatcher = (followed) => {
    const
      urls = new Set((followed || []).map((p) => normalizeUrl(p.store && p.store.url)).filter((u) => u !== '')),
      titles = new Set((followed || []).flatMap((p) => [p.title, p.store && p.store.name]).map(normalizeTitle).filter((t) => t.length >= 4))
    return (url, title) => urls.has(normalizeUrl(url)) || titles.has(normalizeTitle(title))
  }

export {makeFollowMatcher, normalizeUrl}
