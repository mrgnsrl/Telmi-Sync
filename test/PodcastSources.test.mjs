import test from 'node:test'
import assert from 'node:assert/strict'
import {isPodcastStore, appleSearchToPodcasts, appleTopToIds, appleLookupToPodcasts} from '../public/MainEvents/Helpers/PodcastSources.js'

test('podcast stores are recognised', () => {
  assert.equal(isPodcastStore({url: 'https://x/feed.xml', deletable: true}), true)
  assert.equal(isPodcastStore({url: 'https://x/store.json', deletable: true}), false)
  assert.equal(isPodcastStore({url: 'https://x/feed', deletable: false}), false)
  assert.equal(isPodcastStore({url: 'https://x/store.json', deletable: true, podcast: true}), true)
  assert.equal(isPodcastStore({url: 'https://x/feed', deletable: true, podcast: false}), false)
})

test('apple search, chart and lookup', () => {
  const lookup = {results: [
    {collectionId: 2, collectionName: 'B', feedUrl: 'https://b', artworkUrl600: 'ib'},
    {collectionId: 9, collectionName: 'No feed'},
    {collectionId: 1, collectionName: 'A', feedUrl: 'https://a', artistName: 'Radio'}
  ]}
  assert.deepEqual(appleSearchToPodcasts(lookup).map((p) => p.rssFeed), ['https://b', 'https://a'])
  const ids = appleTopToIds({feed: {entry: [{id: {attributes: {'im:id': '1'}}}, {id: {attributes: {'im:id': '2'}}}, {}]}})
  assert.deepEqual(ids, ['1', '2'])
  assert.deepEqual(appleLookupToPodcasts(lookup, ids).map((p) => p.title), ['A', 'B'])
})
