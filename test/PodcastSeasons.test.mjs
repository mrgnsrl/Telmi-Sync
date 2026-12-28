import test from 'node:test'
import assert from 'node:assert/strict'
import {
  groupBySeason, planSeasonPacks, planToBuild, buildSeasonAudioList, makeRecord, episodeId, storyOf, seriesOf,
  cleanEpisodes, splitByDate, partLabel, spokenEpisodeTitle, spokenPackTitle, shortEpisodeTitle
} from '../public/MainEvents/Helpers/PodcastSeasons.js'

const ep = (n, season, extra = {}) => ({
  title: 'Episode numéro ' + n, guid: 'g' + n, episode: String(n), season: season === undefined ? undefined : String(season),
  episodeType: 'full', created_at: new Date(Date.UTC(2024, 0, n)).toUTCString(), download: 'https://x/' + n + '.mp3', image: 'i' + n, ...extra
})
const titled = (n, title, extra = {}) => ep(n, undefined, {title, episode: undefined, ...extra})

test('seasons from tags, bonus apart, unseasoned episodes in "other episodes"', () => {
  const g = groupBySeason([ep(3, 2), ep(1, 1), ep(2, 1), ep(9, 1, {episodeType: 'bonus'}), ep(8)])
  assert.deepEqual(g.map((x) => x.season), [1, 2, 'rest', 'extra'])
  assert.deepEqual(g[0].episodes.map((e) => e.guid), ['g1', 'g2'])
})

test('a single tagged season (everything in season 1) is no season at all', () => {
  const g = groupBySeason([ep(1, 1), ep(2, 1), ep(3, 1)])
  assert.deepEqual(g.map((x) => x.season), [null])
})

test('feed without seasons gives a single group sorted by date when numbers are missing', () => {
  const g = groupBySeason([titled(2, 'Le loup'), titled(1, 'La chèvre')])
  assert.equal(g.length, 1)
  assert.equal(g[0].season, null)
  assert.deepEqual(g[0].episodes.map((e) => e.guid), ['g1', 'g2'])
})

test('season read from titles when the feed has no season tag', () => {
  const g = groupBySeason([titled(1, 'Saison 1 - Le début'), titled(2, 'S02E01 Retour'), titled(3, 'Season 2 ep 2')])
  assert.deepEqual(g.map((x) => [x.season, x.episodes.length]), [[1, 1], [2, 2]])
  assert.equal(groupBySeason([titled(1, 'Un conte'), titled(2, 'Saison 2 - x'), titled(3, 'Un autre conte')]).filter((x) => typeof x.season === 'number').length, 0)
})

test('titles win over wrong season tags (Grimm Académie, Rodolphe et Gala)', () => {
  const eps = []
  for (let s = 1; s <= 9; s++) {
    for (let e = 1; e <= 3; e++) {
      eps.push(ep(s * 10 + e, 1, {title: 'Histoire ' + s + e + ' [S0' + s + ' - EP0' + (4 - e) + ']', episode: String(s * 10 + e)}))
    }
  }
  eps.push(ep(99, undefined, {title: 'Hors-série de Noël', episodeType: 'bonus'}))
  eps.push(ep(98, undefined, {title: 'Un épisode sans saison'}))
  const g = groupBySeason(eps)
  assert.deepEqual(g.map((x) => x.season), [1, 2, 3, 4, 5, 6, 7, 8, 9, 'rest', 'extra'])
  assert.deepEqual(g[0].episodes.map((e) => e.title), ['Histoire 13 [S01 - EP01]', 'Histoire 12 [S01 - EP02]', 'Histoire 11 [S01 - EP03]'])
  const r = groupBySeason([1, 2, 3, 4].map((n) => titled(n, 'S0' + Math.ceil(n / 2) + ' ▪ EP0' + n + ' ▪ Titre ' + n)))
  assert.deepEqual(r.map((x) => x.season), [1, 2])
})

test('episodes tagged bonus but titled with a season go to that season', () => {
  const eps = [1, 2, 3].map((n) => ep(n, undefined, {title: 'X [S0' + n + ' - EP01]', episodeType: 'bonus'}))
  assert.deepEqual(groupBySeason(eps).map((x) => x.season), [1, 2, 3])
})

test('story of a title: stem before the part marker', () => {
  assert.deepEqual(storyOf('Les bêtises 2/4 : Le concert à bulles'), {stem: 'Les bêtises', part: 2, subtitle: 'Le concert à bulles'})
  assert.equal(storyOf('Le Trésor de Rackham le Rouge - 21/21').stem, 'Le Trésor de Rackham le Rouge')
  assert.equal(storyOf('OLI en concert : Violette et les marionnettes (partie 2/2)').part, 2)
  assert.equal(storyOf('Spark à la rescousse - part 1').stem, 'Spark à la rescousse')
  assert.equal(storyOf('Prophète Mohamed – Épisode 6 : De la Mecque à Jérusalem').stem, 'Prophète Mohamed')
  assert.equal(storyOf('IBRAHIM #6').stem, 'IBRAHIM')
  assert.equal(storyOf('La Femme aux deux sourires - E02/03').stem, 'La Femme aux deux sourires')
  assert.equal(storyOf('L\'Iliade et l\'Odyssée 3/6 : Le cheval').stem, 'L\'Iliade et l\'Odyssée')
  assert.equal(storyOf('S08E26 Bioconscience 1/4 : Les récits').stem, 'Bioconscience')
  assert.equal(storyOf('"Le Cavalier noir" de Jake Lamar 5/5 : La finale').stem, 'Le Cavalier noir de Jake Lamar')
  assert.equal(storyOf('Exploration du Système solaire, 1ère partie : Du Soleil').part, 1)
  assert.equal(storyOf('Épisode 1 - Partie 2/2 - Opération Exploratus'), null)
  assert.equal(storyOf('Le panda roux, le carnivore végétarien !'), null)
  assert.equal(storyOf('Journal du 20/08'), null)
})

test('series prefix, flags and dates are not series', () => {
  assert.equal(seriesOf('Petit Lapin - Petit Lapin au camping'), 'Petit Lapin')
  assert.equal(seriesOf('INÉDIT - La tour Eiffel'), null)
  assert.equal(seriesOf('Juillet 2026 - Le grand voyage'), null)
  assert.equal(seriesOf('Histoire enfant - Le foot'), null)
  assert.equal(seriesOf('Un titre sans séparateur'), null)
})

test('stories of 3 episodes or more become packs, series too, short stories stay together in the rest', () => {
  const eps = [
    titled(1, 'Les bêtises 1/3 : Le zoo'), titled(5, 'Les bêtises 2/3 : Le concert'), titled(9, 'Les bêtises 3/3 : Les poules'),
    titled(2, 'Petit Lapin - à la plage'), titled(3, 'Petit Lapin - au ski'), titled(4, 'Petit Lapin - au zoo'),
    titled(6, 'Le loup (partie 1/2)'), titled(8, 'Le loup (partie 2/2)'), titled(7, 'Un conte seul')
  ]
  const g = groupBySeason(eps, 'Mon podcast')
  assert.deepEqual(g.map((x) => [x.kind, x.label, x.episodes.length]), [['story', 'Les bêtises', 3], ['series', 'Petit Lapin', 3], ['rest', null, 3]])
  assert.deepEqual(g[0].episodes.map((e) => e.guid), ['g1', 'g5', 'g9'])
  assert.deepEqual(g[2].episodes.map((e) => e.title), ['Le loup (partie 1/2)', 'Le loup (partie 2/2)', 'Un conte seul'])
})

test('the show name is not a series, a story that is the whole show has no own name', () => {
  const eps = [1, 2, 3, 4].map((n) => titled(n, 'OLI - Conte ' + n)).concat([titled(5, 'Autre conte'), titled(6, 'Encore un')])
  assert.deepEqual(groupBySeason(eps, 'Une histoire et... Oli').map((x) => x.kind), ['all'])
  const whole = groupBySeason([1, 2, 3].map((n) => titled(n, 'Guillemette ' + n + '/3')), 'Guillemette')
  assert.equal(whole[0].label, null)
  assert.equal(planSeasonPacks('u', 'Guillemette', [1, 2, 3].map((n) => titled(n, 'Guillemette ' + n + '/3')), {}, [])[0].title, 'Guillemette')
})

test('promos dropped, rebroadcasts kept once, generic titles never merged', () => {
  const eps = cleanEpisodes([
    titled(1, 'Le panda roux'), titled(9, 'Le panda roux'), titled(10, '(Rediff) Le panda roux'),
    titled(2, 'Podcasts natifs du jeudi 20 août 2026'), titled(3, 'Bande-annonce de la saison'), ep(4, undefined, {episodeType: 'trailer'}),
    titled(5, 'Épisode 1'), titled(6, 'Épisode 1')
  ])
  assert.deepEqual(eps.map((e) => e.guid), ['g1', 'g5', 'g6'])
})

test('long lists are split by year, then season of the year, then month', () => {
  const day = (y, m, d, n) => ({title: 'conte ' + n, guid: 'g' + n, created_at: new Date(Date.UTC(y, m - 1, d)).toUTCString(), download: 'u' + n})
  assert.deepEqual(splitByDate([day(2024, 1, 1, 1), day(2025, 1, 1, 2)]).map((p) => p.part), [null])
  const eps = []
  for (let i = 0; i < 40; i++) eps.push(day(2023, 1 + (i % 11), 1 + (i % 20), 'a' + i))
  for (let i = 0; i < 200; i++) eps.push(day(2024, 1 + (i % 12), 1 + (i % 28), 'b' + i))
  const parts = splitByDate(eps)
  assert.equal(parts[0].part, '2023')
  assert.ok(parts.every((p) => p.episodes.length <= 60))
  assert.equal(new Set(parts.map((p) => p.part)).size, parts.length)
  assert.equal(parts.reduce((n, p) => n + p.episodes.length, 0), 240)
  assert.ok(parts.some((p) => /^2024-s\d$/.test(p.part)))
  assert.equal(partLabel('2024-s1'), 'Hiver 2024')
  assert.equal(partLabel('2024-s3'), 'Été 2024')
  assert.equal(partLabel('2024-03'), 'Mars 2024')
  assert.equal(partLabel('2024-06b'), 'Fin juin 2024')
  // December 21st starts the winter of the next year
  assert.deepEqual(splitByDate(Array.from({length: 50}, (_, i) => day(2025, 12, 21 + (i % 10), i)).concat(Array.from({length: 11}, (_, i) => day(2025, 6, 1 + i, 'x' + i)))).map((p) => p.part), ['2025', '2026'])
  const plan = planSeasonPacks('u', 'Pod', eps, {}, [])
  assert.equal(plan[0].title, 'Pod - 2023 - Hiver') // more than 30 episodes in 2023: seasons of the year
  assert.equal(new Set(plan.map((p) => p.key)).size, plan.length)
})

test('plan: new, up to date, update with new episode, deleted local pack rebuilt', () => {
  const url = 'https://feed', eps = [ep(1, 1), ep(2, 1), ep(3, 2)]
  const plan1 = planSeasonPacks(url, 'Podcast', eps, {}, [])
  assert.deepEqual(plan1.map((p) => p.status), ['new', 'new'])
  assert.equal(plan1[0].title, 'Podcast - Saison 1')
  const records = {}
  plan1.forEach((p, i) => {
    const al = buildSeasonAudioList(p, {cover: 'c', copyright: 'Pub'}, {uuid: 'u' + i})
    records[p.key] = makeRecord(url, p, al, 0)
  })
  assert.deepEqual(planSeasonPacks(url, 'Podcast', eps, records, ['u0', 'u1']).map((p) => p.status), ['uptodate', 'uptodate'])
  const plan3 = planSeasonPacks(url, 'Podcast', [...eps, ep(4, 2)], records, ['u0', 'u1'])
  assert.deepEqual(plan3.map((p) => p.status), ['uptodate', 'update'])
  assert.equal(plan3[1].newCount, 1)
  assert.equal(planToBuild(plan3).length, 1)
  assert.deepEqual(planSeasonPacks(url, 'Podcast', eps, records, ['u1']).map((p) => p.status), ['new', 'uptodate'])
})

test('plan: "remove podcast ads" turned on, the packs built with their ads are rebuilt once', () => {
  const url = 'https://feed', eps = [ep(1, 1), ep(2, 2)], records = {}
  planSeasonPacks(url, 'Podcast', eps, {}, []).forEach((p, i) => {
    records[p.key] = makeRecord(url, p, buildSeasonAudioList(p, {cover: 'c'}, {uuid: 'u' + i}), 0)
  })
  assert.deepEqual(planSeasonPacks(url, 'Podcast', eps, records, ['u0', 'u1'], {}, true).map((p) => p.status), ['update', 'update'])
  planSeasonPacks(url, 'Podcast', eps, records, ['u0', 'u1']).forEach((p, i) => {
    records[p.key] = makeRecord(url, p, {...buildSeasonAudioList(p, {cover: 'c'}, {uuid: 'u' + i}), removeAds: true}, 0)
  })
  assert.equal(records[Object.keys(records)[0]].adsRemoved, true)
  assert.deepEqual(planSeasonPacks(url, 'Podcast', eps, records, ['u0', 'u1'], {}, true).map((p) => p.status), ['uptodate', 'uptodate'])
})

test('a story pack is updated when a new part comes out', () => {
  const url = 'f', eps = [1, 2, 3].map((n) => titled(n, 'Tina et le trésor ' + n + '/4 : chapitre'))
  const p1 = planSeasonPacks(url, 'Tina', eps, {}, [])
  assert.equal(p1[0].key, 'f#story:tina-et-le-tresor')
  const al = buildSeasonAudioList(p1[0], {cover: 'c'}, {uuid: 'u'})
  const records = {[p1[0].key]: makeRecord(url, p1[0], al, 0)}
  const p2 = planSeasonPacks(url, 'Tina', [...eps, titled(4, 'Tina et le trésor 4/4 : fin')], records, ['u'])
  assert.deepEqual(p2.map((p) => [p.status, p.newCount]), [['update', 1]])
})

test('update keeps uuid and bumps version', () => {
  const p = {key: 'k', title: 't', season: 1, episodes: [ep(1, 1)], record: {uuid: 'x', version: 3, age: 4, category: 'C', ids: []}}
  const al = buildSeasonAudioList(p, {cover: 'c'})
  assert.equal(al.uuid, 'x')
  assert.equal(al.version, 4)
  assert.equal(al.update, true)
  assert.equal(buildSeasonAudioList({...p, record: null}, {cover: 'c'}, {uuid: 'n'}).version, 1)
  assert.equal(episodeId({download: 'd'}), 'd')
})

test('spoken titles drop markers, story packs say the episode number', () => {
  assert.equal(spokenEpisodeTitle('Un Nouvel Espoir [S09 - EP05]'), 'Un Nouvel Espoir')
  assert.equal(spokenEpisodeTitle('S02E01 Retour au château'), 'Retour au château')
  assert.equal(spokenEpisodeTitle('Saison 1 - Le début'), 'Le début')
  assert.equal(spokenEpisodeTitle('Episode 3 : La forêt'), 'La forêt')
  assert.equal(spokenEpisodeTitle('#67 Arsène'), 'Arsène')
  assert.equal(spokenEpisodeTitle('12- Le grand retour'), 'Le grand retour')
  assert.equal(spokenEpisodeTitle('Sur les pas de Sacha - REDIFF'), 'Sur les pas de Sacha')
  assert.equal(spokenEpisodeTitle('[S01 - EP01]'), '[S01 - EP01]')
  assert.equal(spokenPackTitle('La Grimm Académie (Histoires pour enfants)', 9), 'La Grimm Académie, Saison 9')
  assert.equal(spokenPackTitle('Pod', 'extra'), 'Pod, Bonus et hors-séries')
  assert.equal(spokenPackTitle('Pod', null, {}, '2024-03'), 'Pod, 2024, mars')
  assert.equal(spokenPackTitle('Pod', 'rest', {}, '2024-s2'), 'Pod, 2024, printemps')
  const al = buildSeasonAudioList({key: 'k', title: 'La Grimm Académie (Histoires pour enfants) - Saison 9', season: 9, part: null, episodes: [{title: 'X [S09 - EP01]', download: 'd'}], record: null}, {title: 'La Grimm Académie (Histoires pour enfants)', cover: 'c'}, {uuid: 'u'})
  assert.equal(al.ttsTitle, 'La Grimm Académie, Saison 9')
  // shown inside the season pack without the season mention
  assert.equal(al.audio[0].title, 'X')
  assert.equal(al.audio[0].ttsTitle, 'X')
  const story = planSeasonPacks('f', 'Octave et Mélo', [1, 2, 3].map((n) => titled(n, 'Les bêtises ' + n + '/3 : Bêtise ' + n)), {}, [])[0]
  const sal = buildSeasonAudioList(story, {title: 'Octave et Mélo', cover: 'c'}, {uuid: 'u'})
  assert.equal(story.title, 'Octave et Mélo - Les bêtises')
  assert.equal(sal.ttsTitle, 'Octave et Mélo, Les bêtises')
  assert.deepEqual(sal.audio.map((a) => a.ttsTitle), ['Épisode 1, Bêtise 1', 'Épisode 2, Bêtise 2', 'Épisode 3, Bêtise 3'])
})

test('two-part stories stay in their season: the season of the other part, the period of the first part', () => {
  const seasoned = groupBySeason([
    ep(1, 1, {title: 'Le loup (partie 1/2)'}), ep(2, undefined, {title: 'Le loup (partie 2/2)'}),
    ep(3, 2, {title: 'La chèvre'}), ep(4, 2, {title: 'Le chat'})
  ])
  assert.deepEqual(seasoned.map((g) => [g.season, g.episodes.map((e) => e.guid)]), [[1, ['g1', 'g2']], [2, ['g3', 'g4']]])

  const day = (y, m, d, n, title) => ({title: title || 'Conte unique ' + n, guid: 'g' + n, created_at: new Date(Date.UTC(y, m - 1, d)).toUTCString(), download: 'u' + n})
  const eps = []
  for (let i = 0; i < 40; i++) eps.push(day(2024, 3, 1 + (i % 15), 'a' + i))
  for (let i = 0; i < 40; i++) eps.push(day(2024, 7, 1 + (i % 15), 'b' + i))
  // part 1 published at the end of spring, part 2 at the start of summer
  eps.push(day(2024, 6, 19, 'p1', 'Le dragon (partie 1/2)'), day(2024, 6, 25, 'p2', 'Le dragon (partie 2/2)'))
  const parts = splitByDate(groupBySeason(eps)[0].episodes)
  const withDragon = parts.filter((p) => p.episodes.some((e) => e.title.startsWith('Le dragon')))
  assert.equal(withDragon.length, 1)
  assert.equal(withDragon[0].part, '2024-s2')
  assert.deepEqual(withDragon[0].episodes.slice(-2).map((e) => e.title), ['Le dragon (partie 1/2)', 'Le dragon (partie 2/2)'])
})

test('remaining episodes: one pack per year, per season of the year when the year has several', async () => {
  const {planSeasonPacks} = await import('../public/MainEvents/Helpers/PodcastSeasons.js')
  const ep = (title, date, season) => ({title, created_at: date, download: 'https://x/' + encodeURIComponent(title) + '.mp3', ...(season ? {season} : {})})
  const episodes = [
    ep('Saison A 1', '2023-01-10T10:00:00Z', 1), ep('Saison A 2', '2023-01-17T10:00:00Z', 1), ep('Saison A 3', '2023-01-24T10:00:00Z', 1),
    ep('Saison B 1', '2023-03-10T10:00:00Z', 2), ep('Saison B 2', '2023-03-17T10:00:00Z', 2), ep('Saison B 3', '2023-03-24T10:00:00Z', 2),
    ep('Le loup gourmand', '2023-02-01T10:00:00Z'), ep('La pluie qui chante', '2023-02-20T10:00:00Z'),
    ep('Un drôle de nuage', '2024-01-05T10:00:00Z'), ep('Le grand voyage du chat', '2024-07-14T10:00:00Z'),
    ep('Pourquoi la mer est salée', '2024-07-30T10:00:00Z')
  ]
  const titles = planSeasonPacks('u', 'Pod', episodes).map((p) => p.title)
  assert.deepEqual(titles, ['Pod - Saison 1', 'Pod - Saison 2', 'Pod - 2023 à 2024'])
})

test('remaining episodes: busy years cut into seasons of the year, quiet years put together', async () => {
  const {planSeasonPacks} = await import('../public/MainEvents/Helpers/PodcastSeasons.js')
  const eps = [], add = (prefix, from, n, stepDays, season) => {
    for (let i = 0; i < n; i++) {
      const d = new Date(Date.parse(from) + i * stepDays * 86400000).toISOString()
      eps.push({title: prefix + ' numero ' + (i + 1) + ' ' + ['lune', 'soleil', 'pluie', 'vent', 'neige'][i % 5] + ' ' + i, created_at: d, download: 'https://x/' + prefix + i + '.mp3', ...(season ? {season} : {})})
    }
  }
  add('S1', '2020-01-01T10:00:00Z', 30, 1, 1); add('S2', '2020-03-01T10:00:00Z', 30, 1, 2)
  add('Conte', '2021-01-05T10:00:00Z', 40, 9, null)   // busy 2021: seasons of the year
  add('Fable', '2022-03-01T10:00:00Z', 3, 30, null)   // quiet 2022 and 2023: together
  add('Mythe', '2023-02-01T10:00:00Z', 2, 30, null)
  const titles = planSeasonPacks('u', 'Pod', eps).map((p) => p.title)
  assert.deepEqual(titles.slice(2), ['Pod - 2021 - Hiver', 'Pod - 2021 - Printemps', 'Pod - 2021 - Été', 'Pod - 2021 - Automne', 'Pod - 2022 à 2023'])
})

test('short label of a pack in its podcast folder', async () => {
  const {seasonShortLabel} = await import('../public/MainEvents/Helpers/PodcastSeasons.js')
  assert.equal(seasonShortLabel({season: 1, part: null}), 'S01')
  assert.equal(seasonShortLabel({season: 4, part: '2023'}), 'S04 2023')
  assert.equal(seasonShortLabel({season: null, part: '2026'}), '2026')
  assert.equal(seasonShortLabel({season: 'rest', part: '2026-s3'}), '2026 E')
  assert.equal(seasonShortLabel({season: 'rest', part: '2025-s1'}), '2025 H')
  assert.equal(seasonShortLabel({season: 'rest', part: 'span-2023', partText: '2023 à 2026'}), '23-26')
  assert.equal(seasonShortLabel({season: 'rest', part: 'span-2024', partText: '2024'}), '2024')
  assert.equal(seasonShortLabel({season: null, part: '2024-03'}), '2024·03')
  assert.equal(seasonShortLabel({season: 'extra', kind: 'extra', part: null}), 'Bonus')
  assert.equal(seasonShortLabel({season: 'story:x', kind: 'story', part: null}), '')
})

test('episode titles leave out the podcast name and the season', () => {

  assert.equal(shortEpisodeTitle('Les Odyssées - S2E3 - Cléopâtre', 'Les Odyssées - France Inter', 2), 'Cléopâtre')
  assert.equal(shortEpisodeTitle('Grimm Académie : La Belle au bois dormant', 'Grimm Académie', 1), 'La Belle au bois dormant')
  assert.equal(shortEpisodeTitle('Bonjour (Les Odyssées)', 'Les Odyssées', null), 'Bonjour')
  assert.equal(shortEpisodeTitle('Quelle histoire ! - Napoléon', 'Quelle histoire', null), 'Napoléon')
  // nothing left, or the name inside another word: kept as it is
  assert.equal(shortEpisodeTitle('Les Odyssées', 'Les Odyssées', null), 'Les Odyssées')
  assert.equal(shortEpisodeTitle('Les Odysséesques', 'Les Odyssées', null), 'Les Odysséesques')
  // the season is only left out of a season pack
  assert.equal(shortEpisodeTitle('Saison 2 - Le loup', 'Contes', null), 'Saison 2 - Le loup')
})
