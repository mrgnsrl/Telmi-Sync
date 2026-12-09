import * as path from 'path'
import runProcess from '../Processes/RunProcess.js'
import {readVoices} from './ConsoleVoices.js'

// Generates the spoken messages of the consoles once (Piper, background process), for the SD card and Wi-Fi.
let running = false, waiting = []

const ensureVoices = (mainWindow, onReady = () => {}) => {
  if (readVoices() !== null) {
    onReady()
    return
  }
  waiting.push(onReady)
  if (running) {
    return
  }
  running = true
  runProcess(mainWindow, path.join('TelmiOS', 'ConsoleVoices.js'), [], () => {}, () => {}, () => {}, () => {
    running = false
    const callbacks = waiting
    waiting = []
    if (readVoices() !== null) {
      callbacks.forEach((cb) => cb())
    }
  })
}

export {ensureVoices}
