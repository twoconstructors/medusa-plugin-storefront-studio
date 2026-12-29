import { useParams } from "react-router-dom"
import { MessageDrawer } from "../../../../components/message-drawer"

const MessagePage = () => {
  const { id = "" } = useParams()
  return <MessageDrawer key={id} messageId={id} />
}

export const handle = {
  // The window's title. Not the visitor's name, which the browser would keep.
  label: "storefrontStudio.messages.message.title",
  translationNs: "translation",
}

export default MessagePage
