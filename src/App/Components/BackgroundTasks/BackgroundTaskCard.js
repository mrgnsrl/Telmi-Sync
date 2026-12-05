import {useLocale} from '../Locale/LocaleHooks.js'
import ProgressBar from '../ProgressBar/ProgressBar.js'

import styles from './BackgroundTasks.module.scss'

function BackgroundTaskCard({processingTask, waitingTasks, errorTasks, isClosable, onCancelTask, onExpand, onRetry, onClose}) {
  const {getLocale} = useLocale()

  return <div className={styles.card}>
    <div className={styles.cardHeader}>
      <span className={styles.ellipsis}>
        {
          processingTask !== null
            ? getLocale(processingTask.task)
            : (errorTasks.length ? getLocale('background-tasks-errors', errorTasks.length) : getLocale('background-tasks-starting'))
        }
      </span>
      <span className={styles.cardButtons}>
        <button className={styles.iconButton} title={getLocale('background-tasks-expand')} onClick={onExpand}>{''}</button>
        {onCancelTask && processingTask !== null && <button className={styles.iconButton} title={getLocale('cancel')} onClick={onCancelTask}>{''}</button>}
        {isClosable && <button className={styles.iconButton} title={getLocale('close')} onClick={onClose}>{''}</button>}
      </span>
    </div>
    {
      processingTask !== null && <>
        <ProgressBar className={styles.progress} current={processingTask.current} total={processingTask.total}/>
        <div className={styles.cardInfo}>
          <span className={styles.ellipsis}>{getLocale(processingTask.message)}</span>
          <span>{processingTask.current}/{processingTask.total}</span>
        </div>
      </>
    }
    {waitingTasks.length > 0 && <div className={styles.cardInfo}>{getLocale('background-tasks-waiting', waitingTasks.length)}</div>}
    {errorTasks.map((e, i) => <div key={i} className={styles.error}>{e.task} : {getLocale(e.message)}</div>)}
    {onRetry && <button className={styles.retryButton} onClick={onRetry}>{getLocale('background-tasks-retry')}</button>}
  </div>
}

export default BackgroundTaskCard
