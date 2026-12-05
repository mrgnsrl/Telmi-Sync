import test from 'node:test'
import assert from 'node:assert/strict'
import {toRanges} from '../public/MainEvents/Helpers/SchoolHolidaysRanges.js'

test('school holidays become first / last day off, merged, past ones dropped', () => {
  const ranges = toRanges([
    {start_date: '2026-12-18T23:00:00+00:00', end_date: '2027-01-03T23:00:00+00:00', population: '-'},
    {start_date: '2026-12-18T23:00:00+00:00', end_date: '2027-01-03T23:00:00+00:00', population: 'Enseignants'},
    {start_date: '2027-04-09T22:00:00+00:00', end_date: '2027-04-25T22:00:00+00:00', population: 'Élèves'},
    {start_date: '2026-10-16T22:00:00+00:00', end_date: '2026-11-01T23:00:00+00:00', population: '-'},
    {start_date: '2027-04-20T22:00:00+00:00', end_date: '2027-04-27T22:00:00+00:00', population: '-'}
  ], new Date('2026-12-05T10:00:00+01:00'))
  assert.deepEqual(ranges, [['2026-12-19', '2027-01-03'], ['2027-04-10', '2027-04-27']])
})
