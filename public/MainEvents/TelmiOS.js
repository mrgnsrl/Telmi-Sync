import {ipcMain} from 'electron'
import * as drivelist from 'drivelist'
import {parseTelmiOSAutorun} from './Helpers/InfFiles.js'
import {readTelmiOSParameters, saveTelmiOSParameters} from './Helpers/TelmiOS.js'
import runProcess from './Processes/RunProcess.js'
import {copyVoicesToSd, sdVoicesUpToDate} from './Helpers/ConsoleVoices.js'
import {ensureVoices} from './Helpers/ConsoleVoicesRunner.js'
import * as path from 'path'
import * as fs from 'fs'

// Replaces the `diskusage` native module: fs.statfs ships with Node since 18.15
// and returns the same figures, with nothing to compile against the ABI.
function checkDiskUsage(drive) {
  const {bsize, blocks, bfree, bavail} = fs.statfsSync(drive)
  return {total: blocks * bsize, free: bfree * bsize, available: bavail * bsize}
}

function mainEventTelmiOS(mainWindow) {
  const checkUsbDevices = async () => {
    const drives = (await drivelist.list()).reduce((acc, d) => [...acc, ...d.mountpoints.map((p) => p.path)], [])

    for (const drive of drives) {
      const telmiOS = parseTelmiOSAutorun(drive)
      if (telmiOS !== null) {
        mainWindow.webContents.send('telmios-data', readTelmiOSParameters({drive, telmiOS}))
        // spoken messages (battery, favorites, names of the menu cards): kept up to date on the card by themselves
        if (!sdVoicesUpToDate(drive)) {
          ensureVoices(mainWindow, () => {
            try {
              copyVoicesToSd(drive)
            } catch (e) {
              console.error('voices-copy : ' + (e && e.message))
            }
          })
        }
        return
      }
    }

    mainWindow.webContents.send('telmios-data', null)
  }

  // ready before the first console is plugged in or reached over Wi-Fi
  setTimeout(() => ensureVoices(mainWindow), 20000)
  setInterval(checkUsbDevices, 5000)
  setTimeout(checkUsbDevices, 500)

  ipcMain.on(
    'telmios-disklist',
    async (event) => {
      mainWindow.webContents.send(
        'telmios-disklist-data',
        (await drivelist.list())
          .filter((d) => d.isRemovable && d.partitionTableType !== null)
          .reduce((acc, d) => [...acc, ...d.mountpoints.map((p) => ({name: d.description, drive: p.path, size: d.size}))], [])
      )
    }
  )

  ipcMain.on(
    'telmios-diskusage',
    async (event, telmiDevice) => mainWindow.webContents.send('telmios-diskusage-data', telmiDevice !== null ? checkDiskUsage(telmiDevice.drive) : null)
  )

  ipcMain.on('telmios-save-parameters', async (event, telmiDevice) => saveTelmiOSParameters(telmiDevice))

  // Logs written by Telmi OS in debug mode, read from the SD card (same shape as GET /api/logs over Wi-Fi).
  ipcMain.on('telmios-logs-get', async (event, telmiDevice) => {
    const
      logsDir = path.join(telmiDevice.drive, '.tmp_update', 'logs'),
      files = {}
    if (fs.existsSync(logsDir)) {
      fs.readdirSync(logsDir).filter((f) => f.endsWith('.log')).forEach((f) => {
        const content = fs.readFileSync(path.join(logsDir, f)).toString('utf8')
        files[f] = content.length > 32768 ? content.substring(content.length - 32768) : content
      })
    }
    mainWindow.webContents.send('telmios-logs-data', {
      debugLogs: fs.existsSync(path.join(telmiDevice.drive, '.tmp_update', 'config', '.logging')),
      files
    })
  })

  ipcMain.on(
    'telmios-update',
    async (event, telmiDevice) => {
      if (telmiDevice === undefined || telmiDevice === null) {
        return
      }

      runProcess(
        mainWindow,
        path.join('TelmiOS', 'Update.js'),
        [telmiDevice.drive],
        () => {},
        (message, current, total) => {
          mainWindow.webContents.send('telmios-update-task', 'telmios-update', message, current, total)
        },
        (error) => {
          mainWindow.webContents.send('telmios-update-error', 'telmios-update', error)
        },
        () => {
          mainWindow.webContents.send('telmios-update-task', '', '', 0, 0)
          checkUsbDevices()
        }
      )
    }
  )

  ipcMain.on(
    'telmios-eject',
    async (event, telmiDevice) => {
      if (telmiDevice === undefined || telmiDevice === null) {
        return
      }
      runProcess(
        mainWindow,
        path.join('TelmiOS', 'Eject.js'),
        [telmiDevice.drive],
        () => {},
        (message, current, total) => {
          mainWindow.webContents.send('telmios-eject-task', 'telmios-eject', message, current, total)
        },
        (error) => {
          mainWindow.webContents.send('telmios-eject-error', 'telmios-eject', error)
        },
        () => {
          mainWindow.webContents.send('telmios-eject-task', '', '', 0, 0)
          checkUsbDevices()
        }
      )
    }
  )

  ipcMain.on(
    'telmios-cardmaker',
    async (event, drive) => {
      if (drive === undefined || drive === null) {
        return
      }
      runProcess(
        mainWindow,
        path.join('TelmiOS', 'CardMaker.js'),
        [drive.drive],
        () => {},
        (message, current, total) => {
          mainWindow.webContents.send('telmios-cardmaker-task', 'telmios-cardmaker', message, current, total)
        },
        (error) => {
          mainWindow.webContents.send('telmios-cardmaker-error', 'telmios-cardmaker', error)
        },
        () => {
          mainWindow.webContents.send('telmios-cardmaker-task', '', '', 0, 0)
          checkUsbDevices()
        }
      )
    }
  )
}

export default mainEventTelmiOS
