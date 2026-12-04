import {useModal} from '../../../Components/Modal/ModalHooks.js'
import ButtonIconWifi from '../../../Components/Buttons/Icons/ButtonIconWifi.js'
import TableHeaderIcon from '../../../Components/Table/TableHeaderIcon.js'
import ModalWifiConsoles from './ModalWifiConsoles.js'

function StoriesTableHeaderIconWifi({selectedStories, setSelectedStories}) {
  const {addModal, rmModal} = useModal()

  return <TableHeaderIcon componentIcon={ButtonIconWifi}
                          title="wifi-consoles"
                          onClick={() => addModal((key) => {
                            const modal = <ModalWifiConsoles key={key}
                                                             selectedStories={selectedStories}
                                                             setSelectedStories={setSelectedStories}
                                                             onClose={() => rmModal(modal)}/>
                            return modal
                          })}/>
}

export default StoriesTableHeaderIconWifi
