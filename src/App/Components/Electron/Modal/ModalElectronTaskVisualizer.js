import {useCallback, useEffect, useState} from 'react'
import {useElectronEmitter, useElectronListener} from '../Hooks/UseElectronEvent.js'
import {createPortal} from 'react-dom'
import ModalTaskVisualizer from '../../Modal/Templates/ModalTasksVisualizer/ModalTasksVisualizer.js'
import BackgroundTaskCard from '../../BackgroundTasks/BackgroundTaskCard.js'
import {BACKGROUND_TASKS_ID} from '../../BackgroundTasks/BackgroundTasksContainer.js'
import {useLocale} from '../../Locale/LocaleHooks.js'

import styles from '../../BackgroundTasks/BackgroundTasks.module.scss'

const {ipcRenderer} = window.require('electron')

function ModalElectronTaskVisualizer({taskName, dataSent, onClose, taskCancellable}) {
  const
    [downloadStarted, setDownloadStarted] = useState(false),
    [processingStory, setProcessingStory] = useState(null),
    [waitingStories, setWaitingStories] = useState([]),
    [errorStories, setErrorStories] = useState([]),
    [isClosable, setIsClosable] = useState(false),
    // the task keeps running in the main process: only its display moves to a small card in the corner
    [inBackground, setInBackground] = useState(false),
    {getLocale} = useLocale(),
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
                                !isClosable && backgroundTarget !== null &&
                                <button className={styles.backgroundButton} onClick={() => setInBackground(true)}>
                                  {getLocale('background-tasks-send')}
                                </button>
                              }/>
}

export default ModalElectronTaskVisualizer
