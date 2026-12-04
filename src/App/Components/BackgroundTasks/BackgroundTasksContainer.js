import styles from './BackgroundTasks.module.scss'

// Portal target: task modals sent to the background render their small card here (bottom right corner)
const BACKGROUND_TASKS_ID = 'background-tasks'

function BackgroundTasksContainer() {
  return <div id={BACKGROUND_TASKS_ID} className={styles.container}/>
}

export {BACKGROUND_TASKS_ID}
export default BackgroundTasksContainer
