// A file of the computer shown in an <img>: as a file:// address. A bare path only worked when the interface itself
// is a file (built app): with "yarn start" the page comes from http://localhost:3000 and "/Users/…/title.png"
// was asked to the development server (no picture). "#", "?" and "%" in a folder name (an external disk "Disque #2")
// broke it in the built app too.
const localFileUrl = (p) => {
  if (typeof p !== 'string' || p === '' || /^(https?|file|data|blob):/i.test(p)) {
    return p
  }
  const posix = p.replace(/\\/g, '/')
  return 'file://' + (posix.startsWith('/') ? '' : '/') +
    encodeURI(posix).replace(/#/g, '%23').replace(/\?/g, '%3F')
}

export {localFileUrl}
