// Words used to name podcast packs (seasons, stories, periods), shared by every screen that plans them.
const seasonPackLabels = (getLocale) => ({
  season: getLocale('season-packs-season'),
  extra: getLocale('season-packs-extra'),
  rest: getLocale('season-packs-rest'),
  undated: getLocale('season-packs-undated'),
  yearSeasons: getLocale('season-packs-year-seasons').split(','),
  months: getLocale('season-packs-months').split(','),
  endOf: getLocale('season-packs-end-of'),
  part: getLocale('season-packs-part'),
  to: getLocale('season-packs-to')
})

export {seasonPackLabels}
