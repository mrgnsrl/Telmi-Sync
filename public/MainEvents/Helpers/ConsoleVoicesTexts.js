// Spoken messages of Telmi OS (Saves/.voice/<id>.mp3). No import: also used by the utility processes.
// VOICES_VERSION changes when a text changes: the consoles then get the new files.
const
  VOICES_VERSION = 4,
  VOICE_TEXTS = {
    battery_low: 'Ma batterie est presque vide. Pense à me recharger !',
    battery_empty: 'Je n\'ai plus de batterie. Je m\'endors. À bientôt !',
    favorite_added: 'Ajoutée à tes histoires préférées.',
    favorite_removed: 'Retirée de tes histoires préférées.',
    // names of the start menu cards, said when the child moves from one to the other.
    // The "!" is for the pronunciation: without it the default voice says "Hispoires" and "Musi".
    menu_stories: 'Histoires !',
    menu_music: 'Musique !',
    menu_nightmode: 'Mode nuit',
    menu_resume: 'Reprendre',
    menu_nightlight: 'Veilleuse'
  },
  // voices that say a word better written another way
  VOICE_TEXTS_BY_VOICE = {
    'fr_FR-dantsu': {menu_stories: 'Histoires', menu_music: 'Musique'}
  },
  voiceTexts = (voice) => ({...VOICE_TEXTS, ...(VOICE_TEXTS_BY_VOICE[voice] || {})})

export {VOICES_VERSION, VOICE_TEXTS, voiceTexts}
