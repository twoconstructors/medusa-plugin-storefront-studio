import { Outlet } from "react-router-dom"
import { MessageList } from "../../../components/message-list"
import { StorefrontLayout } from "../../../components/storefront-layout"
import { Translated } from "../../../components/translated"
import { READ_MESSAGES } from "../../../../constants"

const MessagesPage = () => (
  <StorefrontLayout>
    <MessageList />
    {/* A message, over the list. */}
    <Outlet />
  </StorefrontLayout>
)

export const handle = {
  breadcrumb: () => <Translated text="storefrontStudio.messages.title" />,
  // The window's title.
  label: "storefrontStudio.messages.title",
  translationNs: "translation",
  permissions: READ_MESSAGES,
}

export default MessagesPage
