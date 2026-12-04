import {useRef} from 'react'
import {useLocale} from '../../../Components/Locale/LocaleHooks.js'
import ModalLayoutPadded from '../../../Components/Modal/ModalLayoutPadded.js'
import ModalTitle from '../../../Components/Modal/ModalTitle.js'
import ModalContent from '../../../Components/Modal/ModalContent.js'
import ButtonsContainer from '../../../Components/Buttons/ButtonsContainer.js'
import ButtonIconTextCheck from '../../../Components/Buttons/IconsTexts/ButtonIconTextCheck.js'
import InputText from '../../../Components/Form/Input/InputText.js'
import Form from '../../../Components/Form/Form.js'

function ModalWifiConsoleForm({defaultHost, onValidate, onClose}) {
  const
    {getLocale} = useLocale(),
    hostRef = useRef(),
    tokenRef = useRef(),
    nameRef = useRef()

  return <ModalLayoutPadded isClosable={true} onClose={onClose}>
    <ModalTitle>{getLocale('wifi-add-console')} :</ModalTitle>
    <Form>{
      (validation) => <>
        <ModalContent>
          <p>{getLocale('wifi-transfer-help')}</p>
          <InputText label={getLocale('wifi-host')}
                     id="wifi-host"
                     key="wifi-host"
                     type="text"
                     required={true}
                     defaultValue={defaultHost || ''}
                     placeholder="192.168.1.20"
                     ref={hostRef}/>
          <InputText label={getLocale('wifi-code')}
                     id="wifi-code"
                     key="wifi-code"
                     type="text"
                     required={true}
                     placeholder="123456"
                     ref={tokenRef}/>
          <InputText label={getLocale('wifi-name')}
                     id="wifi-name"
                     key="wifi-name"
                     type="text"
                     required={false}
                     placeholder="Salon"
                     ref={nameRef}/>
        </ModalContent>
        <ButtonsContainer>
          <ButtonIconTextCheck text={getLocale('wifi-add')}
                               rounded={true}
                               onClick={() => validation(
                                 [hostRef, tokenRef, nameRef],
                                 ([host, token, name]) => onValidate(host.trim(), token.trim(), (name || '').trim())
                               )}/>
        </ButtonsContainer>
      </>
    }</Form>
  </ModalLayoutPadded>
}

export default ModalWifiConsoleForm
