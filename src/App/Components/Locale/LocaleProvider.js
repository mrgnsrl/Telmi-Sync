import { useCallback, useState } from 'react'
import LocaleContext from './LocaleContext.js'
import * as locales from '../../../Locales/Locales.js'
import { printf } from '../../Helpers/String.js'

function LocaleProvider ({children}) {
  const
    [lang, setLang] = useState('fr'),
    getLocale = useCallback(
      (string, ...args) => {
        const dict = locales[lang]
        if (dict !== undefined && dict[string]) {
          return printf(dict[string], ...args)
        }
        // error messages "key : detail" (Helpers/ErrorMessages.js): each known key translated, the detail kept
        if (dict !== undefined && typeof string === 'string' && string.includes(' : ')) {
          const parts = string.split(' : ')
          if (dict[parts[0]]) {
            return parts.map((p) => dict[p] ? dict[p] : p).join(' : ')
          }
        }
        return string
      },
      [lang]
    )

  return <LocaleContext.Provider value={{lang, setLang, getLocale}}>{children}</LocaleContext.Provider>
}

export default LocaleProvider
