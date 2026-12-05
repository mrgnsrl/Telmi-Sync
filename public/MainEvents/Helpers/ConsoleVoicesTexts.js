// Spoken messages of Telmi OS (Saves/.voice/<id>.mp3). No import: also used by the utility processes.
// VOICES_VERSION changes when a text changes: the consoles then get the new files.
const
  VOICES_VERSION = 1,
  VOICE_TEXTS = {
    battery_low: 'Ma batterie est presque vide. Pense à me recharger !',
    battery_empty: 'Je n\'ai plus de batterie. Je m\'endors. À bientôt !',
    limit_soon: 'Encore cinq minutes d\'histoires pour aujourd\'hui.',
    limit_reached: 'C\'est fini pour aujourd\'hui. Le dragon va se reposer. À demain !',
    favorite_added: 'Ajoutée à tes histoires préférées.',
    favorite_removed: 'Retirée de tes histoires préférées.'
  }

export {VOICES_VERSION, VOICE_TEXTS}
