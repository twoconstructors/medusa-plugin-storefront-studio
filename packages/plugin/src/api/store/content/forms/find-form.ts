import type { MedusaStoreRequest } from "@medusajs/framework/http"
import {
  blockTypesOf,
  contentTypes,
  recordIn,
} from "../../../../definitions"
import { contactFormBlock } from "../../../../definitions/blocks/contact-form"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../../../modules/storefront-studio"
import type { FormPlace } from "../../../../modules/storefront-studio/domain/form-messages"
import {
  isShownIn,
  liveChannelIds,
} from "../../../../modules/storefront-studio/domain/live"
import { namesOf } from "../../../utils/record-titles"
import {
  channelsOfRecord,
  isRecordVisible,
} from "../../../utils/record-visibility"

/**
 * The form that a visitor of these channels sees now, in this language of the store
 * or, with `null`, in the original. `undefined` when they cannot see it.
 */
export async function findForm(
  scope: MedusaStoreRequest["scope"],
  { entry_id, block_id }: { entry_id: string; block_id: string },
  channelIds: string[],
  locale: string | null
): Promise<FormPlace | undefined> {
  const entry = await scope
    .resolve<StorefrontStudioService>(STOREFRONT_STUDIO_MODULE)
    .findLiveEntryById(entry_id, channelIds, locale)
  const block = entry?.rows[contactFormBlock.model]?.find(
    ({ id }) => id === block_id
  )
  if (
    !entry ||
    // Without its definition, the entry itself is not shown any more.
    !contentTypes.has(entry.type) ||
    // So are its blocks, when the type has none any more.
    !blockTypesOf(entry.type).has(contactFormBlock.type) ||
    !block ||
    !isShownIn(block, entry.locale)
  ) {
    return undefined
  }
  const record = recordIn(entry)
  if (record !== null && !(await isRecordVisible(scope, record, channelIds))) {
    return undefined
  }
  return {
    entry_id,
    entry_type: entry.type,
    // An entry that describes a record has no title of its own.
    entry_title:
      record === null
        ? entry.title
        : ((await namesOf(scope, record.kind, [record.id])).get(record.id) ??
          ""),
    block_id,
    locale: entry.locale,
    sales_channel_id: onlyOne(
      channelIds,
      record === null
        ? liveChannelIds(entry)
        : await channelsOfRecord(scope, record)
    ),
  }
}

/**
 * The channel that the visitor must be in: the only one of the request, or the only
 * one of those that has the form. `null` when it could be several. `ofForm` is
 * `null` for all channels.
 */
function onlyOne(
  ofRequest: string[],
  ofForm: string[] | null
): string | null {
  const [only, ...others] = ofRequest.filter(
    (id) => !ofForm || ofForm.includes(id)
  )
  return only !== undefined && others.length === 0 ? only : null
}
