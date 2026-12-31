// Spoken messages of Telmi OS (Saves/.voice/<id>.mp3). No import: also used by the utility processes.
// VOICES_VERSION changes when a text changes: the consoles then get the new files.
const
  VOICES_VERSION = 3,
  VOICE_TEXTS = {
    battery_low: 'Ma batterie est presque vide. Pense à me recharger !',
    battery_empty: 'Je n\'ai plus de batterie. Je m\'endors. À bientôt !',
    favorite_added: 'Ajoutée à tes histoires préférées.',
    favorite_removed: 'Retirée de tes histoires préférées.',
    // names of the start menu cards, said when the child moves from one to the other.
    // Not the bare words: alone, Piper says "Hispoires" and "Musi" (dull t, final k lost).
    menu_stories: 'Mes histoires.',
    menu_music: 'La musique.',
    menu_nightmode: 'Mode nuit',
    menu_resume: 'Reprendre',
    menu_nightlight: 'Veilleuse'
  }

export {VOICES_VERSION, VOICE_TEXTS}
