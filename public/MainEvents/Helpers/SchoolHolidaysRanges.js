// French school holidays -> Saves/.holidays ranges of Telmi OS. No import: tested with node:test.
const
  ZONES = ['Zone A', 'Zone B', 'Zone C', 'Corse'],

  pad = (n) => String(n).padStart(2, '0'),
  dayOf = (date) => date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()),

  // Records of the dataset -> merged ranges. start_date = first day off at midnight (Paris),
  // end_date = day classes start again: the last day off is the day before.
  toRanges = (records, today = new Date()) => {
    const ranges = (records || [])
      .filter((r) => r && r.start_date && r.end_date && r.population !== 'Enseignants')
      .map((r) => {
        const
          start = new Date(new Date(r.start_date).toLocaleString('en-US', {timeZone: 'Europe/Paris'})),
          end = new Date(new Date(r.end_date).toLocaleString('en-US', {timeZone: 'Europe/Paris'}))
        end.setDate(end.getDate() - 1)
        return [dayOf(start), dayOf(end)]
      })
      .filter(([from, to]) => from <= to && to >= dayOf(today))
      .sort((a, b) => a[0].localeCompare(b[0]))
    const merged = []
    ranges.forEach((r) => {
      const last = merged[merged.length - 1]
      if (last !== undefined && r[0] <= last[1]) {
        last[1] = r[1] > last[1] ? r[1] : last[1]
      } else {
        merged.push([...r])
      }
    })
    return merged.slice(0, 64)
  }

export {ZONES, dayOf, toRanges}
