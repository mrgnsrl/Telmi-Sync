import {useModal} from '../../../Components/Modal/ModalHooks.js'
import ButtonIconClone from '../../../Components/Buttons/Icons/ButtonIconClone.js'
import TableHeaderIcon from '../../../Components/Table/TableHeaderIcon.js'
import ModalStoriesDuplicates from './ModalStoriesDuplicates.js'

function StoriesTableHeaderIconDuplicates() {
  const {addModal, rmModal} = useModal()

  return <TableHeaderIcon componentIcon={ButtonIconClone}
                          title="stories-duplicates"
                          onClick={() => addModal((key) => {
                            const modal = <ModalStoriesDuplicates key={key} onClose={() => rmModal(modal)}/>
                            return modal
                          })}/>
}

export default StoriesTableHeaderIconDuplicates
