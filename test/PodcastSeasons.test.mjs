import test from 'node:test'
import assert from 'node:assert/strict'
import {groupBySeason, planSeasonPacks, planToBuild, buildSeasonAudioList, makeRecord, episodeId} from '../public/MainEvents/Helpers/PodcastSeasons.js'

const ep = (n, season, extra = {}) => ({
  title: 'Ep ' + n, guid: 'g' + n, episode: String(n), season: season === undefined ? undefined : String(season),
  episodeType: 'full', created_at: new Date(2024, 0, n).toUTCString(), download: 'https://x/' + n + '.mp3', image: 'i' + n, ...extra
})

test('groups by season, bonus and unseasoned go to extra, sorted', () => {
  const g = groupBySeason([ep(3, 2), ep(1, 1), ep(2, 1), ep(9, 1, {episodeType: 'bonus'}), ep(8)])
  assert.deepEqual(g.map((x) => x.season), [1, 2, 'extra'])
  assert.deepEqual(g[0].episodes.map((e) => e.guid), ['g1', 'g2'])
  assert.equal(g[2].episodes.length, 2)
})

test('feed without seasons gives a single group sorted by date when numbers are missing', () => {
  const g = groupBySeason([ep(2, undefined, {episode: undefined}), ep(1, undefined, {episode: undefined})])
  assert.equal(g.length, 1)
  assert.equal(g[0].season, null)
  assert.deepEqual(g[0].episodes.map((e) => e.guid), ['g1', 'g2'])
})

test('season read from titles when the feed has no season tag', () => {
  const g = groupBySeason([ep(1, undefined, {title: 'Saison 1 - Le début'}), ep(2, undefined, {title: 'S02E01 Retour'}), ep(3, undefined, {title: 'Season 2 ep 2'})])
  assert.deepEqual(g.map((x) => [x.season, x.episodes.length]), [[1, 1], [2, 2]])
  assert.equal(groupBySeason([ep(1, undefined, {title: 'Un conte'}), ep(2, undefined, {title: 'Saison 2 - x'})]).length, 1)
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

test('update keeps uuid and bumps version', () => {
  const p = {key: 'k', title: 't', season: 1, episodes: [ep(1, 1)], record: {uuid: 'x', version: 3, age: 4, category: 'C', ids: []}}
  const al = buildSeasonAudioList(p, {cover: 'c'})
  assert.equal(al.uuid, 'x')
  assert.equal(al.version, 4)
  assert.equal(al.update, true)
  assert.equal(buildSeasonAudioList({...p, record: null}, {cover: 'c'}, {uuid: 'n'}).version, 1)
  assert.equal(episodeId({download: 'd'}), 'd')
})

test('titles win over wrong season tags (Grimm Academie style)', () => {
  const eps = []
  for (let s = 1; s <= 9; s++) {
    for (let e = 1; e <= 3; e++) {
      eps.push(ep(s * 10 + e, 1, {title: 'Histoire [S0' + s + ' - EP0' + (4 - e) + ']', episode: String(s * 10 + e)}))
    }
  }
  eps.push(ep(99, undefined, {title: 'Hors-série de Noël', episodeType: 'bonus'}))
  eps.push(ep(98, undefined, {title: 'Un épisode sans saison'}))
  const g = groupBySeason(eps)
  assert.deepEqual(g.map((x) => x.season), [1, 2, 3, 4, 5, 6, 7, 8, 9, 'extra'])
  assert.deepEqual(g[0].episodes.map((e) => e.title), ['Histoire [S01 - EP01]', 'Histoire [S01 - EP02]', 'Histoire [S01 - EP03]'])
  assert.equal(g[9].episodes.length, 2)
})

test('episodes tagged bonus but titled with a season go to that season', () => {
  const eps = [1, 2, 3].map((n) => ep(n, undefined, {title: 'X [S0' + n + ' - EP01]', episodeType: 'bonus'}))
  assert.deepEqual(groupBySeason(eps).map((x) => x.season), [1, 2, 3])
})

test('long seasons are split by year, then quarter, then month', async () => {
  const {splitByDate, planSeasonPacks, partLabel} = await import('../public/MainEvents/Helpers/PodcastSeasons.js')
  const day = (y, m, d, n) => ({title: 't' + n, guid: 'g' + n, created_at: new Date(Date.UTC(y, m - 1, d)).toUTCString(), download: 'u' + n})
  const short = [day(2024, 1, 1, 1), day(2025, 1, 1, 2)]
  assert.deepEqual(splitByDate(short).map((p) => p.part), [null])
  const eps = []
  for (let i = 0; i < 40; i++) eps.push(day(2023, 1 + (i % 12), 1 + (i % 28), 'a' + i))
  for (let i = 0; i < 365; i++) eps.push(day(2024, 1 + Math.floor(i / 31) % 12, 1 + (i % 28), 'b' + i))
  const parts = splitByDate(eps)
  assert.equal(parts[0].part, '2023')
  assert.ok(parts.every((p) => p.episodes.length <= 60))
  assert.equal(parts.reduce((n, p) => n + p.episodes.length, 0), 405)
  assert.equal(partLabel('2024-q2', {quarter: 'T'}), '2024 T2')
  assert.equal(partLabel('2024-03'), '03/2024')
  const plan = planSeasonPacks('u', 'Pod', eps, {}, [])
  assert.ok(plan.length > 2)
  assert.equal(plan[0].title, 'Pod - 2023')
  assert.equal(new Set(plan.map((p) => p.key)).size, plan.length)
})

test('spoken titles drop season markers and subtitles', async () => {
  const {spokenEpisodeTitle, spokenPackTitle, buildSeasonAudioList} = await import('../public/MainEvents/Helpers/PodcastSeasons.js')
  assert.equal(spokenEpisodeTitle('Un Nouvel Espoir [S09 - EP05]'), 'Un Nouvel Espoir')
  assert.equal(spokenEpisodeTitle('S02E01 Retour au château'), 'Retour au château')
  assert.equal(spokenEpisodeTitle('Saison 1 - Le début'), 'Le début')
  assert.equal(spokenEpisodeTitle('Episode 3 : La forêt'), 'La forêt')
  assert.equal(spokenEpisodeTitle('Les Trois cheveux d\'or du diable [S09 - EP07]'), 'Les Trois cheveux d\'or du diable')
  assert.equal(spokenEpisodeTitle('[S01 - EP01]'), '[S01 - EP01]')
  assert.equal(spokenPackTitle('La Grimm Académie (Histoires pour enfants)', 9), 'La Grimm Académie, Saison 9')
  assert.equal(spokenPackTitle('Pod', 'extra'), 'Pod, Hors saison')
  assert.equal(spokenPackTitle('Pod', null, {}, '2024-03'), 'Pod, mars 2024')
  const al = buildSeasonAudioList({key: 'k', title: 'La Grimm Académie (Histoires pour enfants) - Saison 9', season: 9, part: null, episodes: [{title: 'X [S09 - EP01]', download: 'd'}], record: null}, {title: 'La Grimm Académie (Histoires pour enfants)', cover: 'c'}, {uuid: 'u'})
  assert.equal(al.ttsTitle, 'La Grimm Académie, Saison 9')
  assert.equal(al.audio[0].title, 'X [S09 - EP01]')
  assert.equal(al.audio[0].ttsTitle, 'X')
})
