import {useCallback, useEffect, useState} from 'react'
import {useElectronEmitter, useElectronListener} from '../Hooks/UseElectronEvent.js'
import {createPortal} from 'react-dom'
import ModalTaskVisualizer from '../../Modal/Templates/ModalTasksVisualizer/ModalTasksVisualizer.js'
import BackgroundTaskCard from '../../BackgroundTasks/BackgroundTaskCard.js'
import {BACKGROUND_TASKS_ID} from '../../BackgroundTasks/BackgroundTasksContainer.js'
import {useLocale} from '../../Locale/LocaleHooks.js'
import {useTelmiSyncParams} from '../../TelmiSyncParams/TelmiSyncParamsHooks.js'

import styles from '../../BackgroundTasks/BackgroundTasks.module.scss'

const
  {ipcRenderer} = window.require('electron'),
  // downloads: shown in the corner card by default (setting downloadsInBackground), with a "Retry" button
  // for what still failed after the automatic attempts (<task>-retry in the main process)
  DOWNLOAD_TASKS = ['store-download', 'store-build', 'season-packs-build', 'stories-transfer-wifi'],
  // transfers too start in the corner card (and show in the Téléchargements tab), but have nothing to retry
  BACKGROUND_TASKS = [...DOWNLOAD_TASKS, 'stories-transfer', 'musics-transfer', 'stories-transfer-wifi', 'music-transfer-wifi', 'telmios-update', 'telmios-wifi-update', 'free-music-download']

function ModalElectronTaskVisualizer({taskName, dataSent, onClose, taskCancellable}) {
  const
    [downloadStarted, setDownloadStarted] = useState(false),
    [processingStory, setProcessingStory] = useState(null),
    [waitingStories, setWaitingStories] = useState([]),
    [errorStories, setErrorStories] = useState([]),
    [isClosable, setIsClosable] = useState(false),
    // the task keeps running in the main process: only its display moves to a small card in the corner
    {params} = useTelmiSyncParams(),
    isDownload = DOWNLOAD_TASKS.includes(taskName),
    [inBackground, setInBackground] = useState(() => BACKGROUND_TASKS.includes(taskName) && !(params && params.downloadsInBackground === false)),
    {getLocale} = useLocale(),
    onRetry = useCallback(() => {
      setErrorStories([])
      setDownloadStarted(false)
      ipcRenderer.send(taskName + '-retry')
    }, [taskName]),
    onCancel = useCallback(() => ipcRenderer.send(taskName + '-cancel'), [taskName])

  useElectronListener(
    taskName + '-task',
    (title, message, current, total) => {
      setDownloadStarted(true)
      if (title === '' && message === '' && current === 0 && total === 0) {
        setProcessingStory(null)
      } else {
        setProcessingStory({task: title, message, current, total})
      }
    },
    [setProcessingStory]
  )

  useElectronListener(
    taskName + '-waiting',
    (waitingStories) => setWaitingStories(waitingStories.map((s) => s.title)),
    [setWaitingStories]
  )

  useElectronListener(
    taskName + '-error',
    (title, error) => setErrorStories((errors) => ([
      ...errors,
      {
        task: title,
        message: error
      }
    ])),
    [setErrorStories]
  )

  useElectronEmitter(taskName, dataSent)

  useEffect(() => {
    if (downloadStarted && processingStory === null && !waitingStories.length) {
      if (!errorStories.length) {
        onClose()
      } else {
        setIsClosable(true)
      }
    } else {
      setIsClosable(false)
    }
  }, [downloadStarted, processingStory, waitingStories, errorStories, onClose, setIsClosable])

  const backgroundTarget = document.getElementById(BACKGROUND_TASKS_ID)

  if (inBackground && backgroundTarget !== null) {
    return createPortal(
      <BackgroundTaskCard processingTask={processingStory}
                          waitingTasks={waitingStories}
                          errorTasks={errorStories}
                          isClosable={isClosable}
                          onCancelTask={taskCancellable ? onCancel : undefined}
                          onExpand={() => setInBackground(false)}
                          onRetry={isDownload && isClosable && errorStories.length ? onRetry : undefined}
                          onClose={onClose}/>,
      backgroundTarget
    )
  }

  return <ModalTaskVisualizer errorTasks={errorStories}
                              processingTask={processingStory}
                              onCancelTask={taskCancellable ? onCancel : undefined}
                              waitingTasks={waitingStories}
                              isClosable={isClosable}
                              onClose={onClose}
                              footer={
                                isDownload && isClosable && errorStories.length > 0
                                  ? <button className={styles.backgroundButton} onClick={onRetry}>
                                    {getLocale('background-tasks-retry')}
                                  </button>
                                  : !isClosable && backgroundTarget !== null &&
                                  <button className={styles.backgroundButton} onClick={() => setInBackground(true)}>
                                    {getLocale('background-tasks-send')}
                                  </button>
                              }/>
}

export default ModalElectronTaskVisualizer
