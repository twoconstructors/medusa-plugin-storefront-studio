import layout from "./styles/layout.css?inline"
import settings from "./styles/settings.css?inline"
import menus from "./styles/menus.css?inline"
import socialLinks from "./styles/social-links.css?inline"
import lists from "./styles/lists.css?inline"
import productList from "./styles/product-list.css?inline"
import messages from "./styles/messages.css?inline"
import redirects from "./styles/redirects.css?inline"
import emptyList from "./styles/empty-list.css?inline"
import listColumns from "./styles/list-columns.css?inline"
import listMarks from "./styles/list-marks.css?inline"
import recordSection from "./styles/record-section.css?inline"
import shared from "./styles/shared.css?inline"
import editor from "./styles/editor.css?inline"
import preview from "./styles/preview.css?inline"
import history from "./styles/history.css?inline"
import previewStates from "./styles/preview-states.css?inline"
import notices from "./styles/notices.css?inline"
import schedule from "./styles/schedule.css?inline"
import medusaEdits from "./styles/medusa-edits.css?inline"
import fields from "./styles/fields.css?inline"
import blocks from "./styles/blocks.css?inline"
import dragging from "./styles/dragging.css?inline"
import listField from "./styles/list-field.css?inline"
import addBlockDrawer from "./styles/add-block-drawer.css?inline"
import pagination from "./styles/pagination.css?inline"
import images from "./styles/images.css?inline"
import sideDrawer from "./styles/side-drawer.css?inline"
import imageDrawer from "./styles/image-drawer.css?inline"
import imageField from "./styles/image-field.css?inline"
import pickers from "./styles/pickers.css?inline"
import chosen from "./styles/chosen.css?inline"
import oldAddresses from "./styles/old-addresses.css?inline"
import links from "./styles/links.css?inline"
import uploads from "./styles/uploads.css?inline"
import tips from "./styles/tips.css?inline"
import dateField from "./styles/date-field.css?inline"
import richText from "./styles/rich-text.css?inline"
import choices from "./styles/choices.css?inline"
import dialogs from "./styles/dialogs.css?inline"
import publishSummary from "./styles/publish-summary.css?inline"
import phone from "./styles/phone.css?inline"
import narrow from "./styles/narrow.css?inline"

/**
 * What Medusa's own admin has no Tailwind class for, one file for each screen or shared
 * part. A store's build always has the classes that Medusa's admin uses, and our screens
 * use those too; it can skip a class that only we use, so that belongs in one of these.
 *
 * Of two rules that count the same, the later one wins, so the order matters: what is for
 * a phone or for a screen with little room comes last.
 */
const styles = [
  layout,
  settings,
  menus,
  socialLinks,
  lists,
  productList,
  messages,
  redirects,
  emptyList,
  listColumns,
  listMarks,
  recordSection,
  shared,
  editor,
  preview,
  history,
  previewStates,
  notices,
  schedule,
  medusaEdits,
  fields,
  blocks,
  dragging,
  listField,
  addBlockDrawer,
  pagination,
  images,
  sideDrawer,
  imageDrawer,
  imageField,
  pickers,
  chosen,
  oldAddresses,
  links,
  uploads,
  tips,
  dateField,
  richText,
  choices,
  dialogs,
  publishSummary,
  phone,
  narrow,
].join("\n")

/** For each screen that begins one of ours. React puts it into the page once. */
export const StudioStyles = () => (
  <style href="storefront-studio" precedence="default">
    {styles}
  </style>
)
