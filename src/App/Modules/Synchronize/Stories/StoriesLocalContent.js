import {useCallback, useMemo} from 'react'
import {useModal} from '../../../Components/Modal/ModalHooks.js'
import {useTelmiOS} from '../../../Components/TelmiOS/TelmiOSHooks.js'
import {useLocalStories} from '../../../Components/LocalStories/LocalStoriesHooks.js'

import StoriesTable from './StoriesTable.js'
import StoriesTableHeaderIconMerge from './StoriesTableHeaderIconMerge.js'
import StoriesTableHeaderIconWifi from './StoriesTableHeaderIconWifi.js'
import StoriesTableHeaderIconDuplicates from './StoriesTableHeaderIconDuplicates.js'
import ModalStoriesOptimizeAudio from './ModalStoriesOptimizeAudio.js'
import ModalPlayerLauncher from '../../Studio/Player/ModalPlayerLauncher.js'
import {packKeys} from './ModalWifiConsoles.js'

const {ipcRenderer} = window.require('electron')

function StoriesLocalContent({setSelectedStories, selectedStories}) {
  const
    localStories = useLocalStories(),
    {stories: telmiOSStories} = useTelmiOS(),
    {addModal, rmModal} = useModal(),

    stories = useMemo(
      () => {
        const
          tStories = telmiOSStories.reduce((acc, s) => ({...acc, [s.uuid]: s.version}), {}),
          // on the console under another id (same title, or same podcast season): not offered again either
          tKeys = new Set(telmiOSStories.flatMap(packKeys))
        return localStories.map((s) => ({
          ...s,
          cellDisabled: tStories[s.uuid] !== undefined
            ? tStories[s.uuid] >= s.version
            : packKeys(s).some((k) => tKeys.has(k))
        }))
      },
      [localStories, telmiOSStories]
    ),

    onOptimizeAudio = useCallback(
      (story) => {
        addModal((key) => {
          const modal = <ModalStoriesOptimizeAudio key={key}
                                                   stories={[story]}
                                                   onClose={() => rmModal(modal)}/>
          return modal
        })
      },
      [addModal, rmModal]
    ),

    onOptimizeAudioSelected = useCallback(
      () => {
        addModal((key) => {
          const modal = <ModalStoriesOptimizeAudio key={key}
                                                   stories={selectedStories}
                                                   onClose={() => rmModal(modal)}/>
          return modal
        })
        setSelectedStories([])
      },
      [addModal, setSelectedStories, selectedStories, rmModal]
    ),

    onPlay = useCallback(
      (story) => {
        addModal((key) => {
          const modal = <ModalPlayerLauncher key={'modal-launcher-' + key}
                                             storyMetadata={story}
                                             onClose={() => rmModal(modal)}/>
          return modal
        })
      },
      [addModal, rmModal]
    ),


    onEdit = useCallback(
      (story) => ipcRenderer.send('local-stories-update', [story]),
      []
    ),
    onEditSelected = useCallback(
      (stories) => ipcRenderer.send('local-stories-update', stories),
      []
    ),
    onDelete = useCallback(
      (stories) => ipcRenderer.send('local-stories-delete', stories),
      []
    ),
    additionalHeaderButtons = useMemo(
      () => <>
        <StoriesTableHeaderIconWifi selectedStories={selectedStories} setSelectedStories={setSelectedStories}/>
        <StoriesTableHeaderIconDuplicates/>
        {
          selectedStories.length > 1 &&
          <StoriesTableHeaderIconMerge selectedStories={selectedStories} setSelectedStories={setSelectedStories}/>
        }
      </>,
      [selectedStories, setSelectedStories]
    )

  return <StoriesTable id="stories-local"
                       stories={stories}
                       onOptimizeAudio={onOptimizeAudio}
                       onOptimizeAudioSelected={onOptimizeAudioSelected}
                       onPlay={onPlay}
                       onEdit={onEdit}
                       onEditSelected={onEditSelected}
                       onDelete={onDelete}
                       setSelectedStories={setSelectedStories}
                       selectedStories={selectedStories}
                       additionalHeaderButtons={additionalHeaderButtons}/>
}

export default StoriesLocalContent
