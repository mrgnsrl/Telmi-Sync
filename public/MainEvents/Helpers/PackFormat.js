// Format of the packs built by Telmi Sync (metadata.json "packFormat").
//
// Every change of how packs are built adds a line here, with what has to be redone in the packs built before.
// Those are then brought up to date by themselves in the background (Stores.js, Processes/Store/StoreRepair.js):
// only the parts listed are redone, never the whole pack (no episode downloaded again), the version is bumped and
// the files changed listed in patch.json, so the consoles only receive those files.
//
// Steps:
//  - 'metadata': metadata.json (age, season label, podcast)
//  - 'images'  : pictures of the episodes, title.png and cover.png
//  - 'titles'  : episode titles shown / read aloud (notes.json, s*.mp3), season.mp3 and series.mp3
const
  PACK_MIGRATIONS = [
    {format: 2, steps: ['images'], why: 'pictures mixed up between episodes (two downloads in the same millisecond)'},
    {format: 3, steps: ['metadata'], why: 'age of podcast packs, season label shown on the console'},
    {format: 4, steps: ['titles'], why: 'episode titles without the podcast name nor the season, short names read in the podcast folder'}
  ],
  CURRENT_PACK_FORMAT = PACK_MIGRATIONS.reduce((max, m) => Math.max(max, m.format), 1),

  // steps to bring a pack of this format up to date ([] when up to date)
  stepsFor = (format) => [...new Set(PACK_MIGRATIONS
    .filter((m) => m.format > (typeof format === 'number' ? format : 1))
    .flatMap((m) => m.steps))]

export {PACK_MIGRATIONS, CURRENT_PACK_FORMAT, stepsFor}
