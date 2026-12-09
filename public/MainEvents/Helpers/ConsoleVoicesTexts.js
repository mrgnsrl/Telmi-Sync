// Spoken messages of Telmi OS (Saves/.voice/<id>.mp3). No import: also used by the utility processes.
// VOICES_VERSION changes when a text changes: the consoles then get the new files.
const
  VOICES_VERSION = 2,
  VOICE_TEXTS = {
    battery_low: 'Ma batterie est presque vide. Pense à me recharger !',
    battery_empty: 'Je n\'ai plus de batterie. Je m\'endors. À bientôt !',
    limit_soon: 'Encore cinq minutes d\'histoires pour aujourd\'hui.',
    limit_reached: 'C\'est fini pour aujourd\'hui. Le dragon va se reposer. À demain !',
    favorite_added: 'Ajoutée à tes histoires préférées.',
    favorite_removed: 'Retirée de tes histoires préférées.',
    // names of the start menu cards, said when the child moves from one to the other
    menu_stories: 'Histoires',
    menu_music: 'Musique',
    menu_nightmode: 'Mode nuit',
    menu_resume: 'Reprendre',
    menu_nightlight: 'Veilleuse'
  }

export {VOICES_VERSION, VOICE_TEXTS}
