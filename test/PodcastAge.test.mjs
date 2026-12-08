import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ageFromText} from '../public/MainEvents/Helpers/PodcastAgeText.js'

test('age written in a podcast description', () => {
  assert.equal(ageFromText('Des histoires pour les enfants dès 5 ans'), 5)
  assert.equal(ageFromText('Un podcast pour les 3-6 ans'), 3)
  assert.equal(ageFromText('Pour les 7 à 12 ans, chaque semaine'), 7)
  assert.equal(ageFromText('À partir de 8 ans'), 8)
  assert.equal(ageFromText('Contes 4/8 ans'), 4)
  assert.equal(ageFromText('Stories for ages 6+'), 6)
  assert.equal(ageFromText('6 ans et plus'), 6)
  assert.equal(ageFromText('Les 30 ans du festival'), null)
  assert.equal(ageFromText('Saison 2 : 12 épisodes'), null)
  assert.equal(ageFromText(''), null)
})
