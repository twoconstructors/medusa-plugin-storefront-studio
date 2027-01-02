import type { Context } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  blockTypesOf,
  contentTypes,
  copySlug,
  listsOf,
  withListsOf,
  withoutIds,
  withoutItemIds,
  withoutReplaces,
  type Definition,
  type DraftContent,
  type StoredContent,
} from "../../../definitions"
import { isStorableText } from "../../../definitions/storable-text"
import type { Draft } from "../entries"
import { slotOf } from "../placements"
import type { Internals } from "./internals"
import { findPlacedEntryId } from "./placements"
import { read } from "./sql"
import { retrieveEntry } from "./versions"

/* The content of an entry that is a copy. */

export async function copyDefault(
  internals: Internals,
  type: string,
  sharedContext: Context
): Promise<DraftContent | undefined> {
  const slot = slotOf(type, null)
  const id = slot && (await findPlacedEntryId(internals, slot, sharedContext))
  if (id === undefined) {
    return undefined
  }
  const { draft } = await retrieveEntry(internals, id, sharedContext)
  return copyOf(type, draft)
}

export async function copyOther(
  internals: Internals,
  type: string,
  id: string,
  sharedContext: Context
): Promise<DraftContent | undefined> {
  const [found] = isStorableText(id)
    ? await read<{ id: string }>(
        `select id from storefront_studio_entry
         where id = ? and type = ? and deleted_at is null`,
        [id, type],
        sharedContext
      )
    : []
  if (!found) {
    return undefined
  }
  const { draft } = await retrieveEntry(internals, id, sharedContext)
  return copyOf(type, draft)
}

export async function copyContent(
  internals: Internals,
  id: string,
  sharedContext: Context
): Promise<{ type: string; content: DraftContent }> {
  const { type, draft: current } = await retrieveEntry(
    internals,
    id,
    sharedContext
  )
  const definition = contentTypes.get(type)
  if (!definition) {
    // Nobody knows its images and its lists, which the copy would lose.
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `There is no content type "${type}" any more, so this cannot be duplicated.`
    )
  }
  if (definition.record !== undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `This belongs to one ${definition.record}, which has no second one, so it cannot be duplicated.`
    )
  }
  if (definition.role !== undefined) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "There can be only one of these in each place, so it cannot be duplicated."
    )
  }
  const draft = copyOf(type, current)
  // The addresses in every language together: an entry without one of its own
  // in a language has the original's there.
  const found = await read<{ slug: string }>(
    `select slug from (
       select e.type, v.slug from storefront_studio_entry_version v
         join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
         where v.status = 'draft' and v.deleted_at is null
       union
       select e.type, t.value->>'slug' from storefront_studio_entry_version v
         join storefront_studio_entry e on e.id = v.entry_id and e.deleted_at is null
         cross join jsonb_each(v.content->'translations') t
         where v.status = 'draft' and v.deleted_at is null
       union
       select type, slug from storefront_studio_entry where deleted_at is null
       union
       select e.type, l.slug from storefront_studio_entry_locale l
         join storefront_studio_entry e on e.id = l.entry_id and e.deleted_at is null
         where l.deleted_at is null
     ) addresses
     where type = ? and slug like '%-copy%'`,
    [type],
    sharedContext
  )
  const taken = new Set(found.map(({ slug }) => slug))
  const title =
    draft.title === "" || draft.title.endsWith(" (copy)")
      ? draft.title
      : `${draft.title} (copy)`
  return {
    type,
    content: {
      ...draft,
      title,
      slug: copySlug(draft.slug, taken),
      translations: Object.fromEntries(
        Object.entries(draft.translations).map(([locale, translation]) => [
          locale,
          {
            ...translation,
            slug: copySlug(translation.slug, taken),
            // The copy's new title must not make this one out of date.
            ...(translation.title?.original === draft.title && {
              title: { ...translation.title, original: title },
            }),
          },
        ])
      ),
    },
  }
}

/** The same entry or block without the lists that its definition does not have. */
const withDefinedLists = <Owner extends Pick<StoredContent, "fields">>(
  owner: Owner,
  definition: Definition | undefined
): Owner =>
  withListsOf(
    owner,
    definition ? listsOf(definition).map(([name]) => name) : []
  )

/**
 * The content of a draft for another entry, in which blocks and items get ids of
 * their own. Blocks and lists without a definition are left out: they could not get
 * ids that fit a table.
 */
function copyOf(type: string, draft: Draft): DraftContent {
  const { title, slug, sales_channel_ids, translations, ...own } =
    withoutReplaces(draft)
  return {
    title,
    slug,
    sales_channel_ids,
    translations,
    fields: withoutPublishDay(
      type,
      withoutItemIds(withDefinedLists(own, contentTypes.get(type))).fields
    ),
    blocks: own.blocks.flatMap((block) => {
      const blockType = blockTypesOf(type).get(block.type)
      return blockType ? [withoutIds(withDefinedLists(block, blockType))] : []
    }),
  }
}

/** A copy has its own first publish. */
const withoutPublishDay = (
  type: string,
  fields: DraftContent["fields"]
): DraftContent["fields"] =>
  Object.fromEntries(
    Object.entries(fields).map(([name, value]) => {
      const field = contentTypes.get(type)?.fields[name]
      const isPublishDay = field?.kind === "date" && field.isPublishDay
      return [name, isPublishDay ? field.empty : value]
    })
  )
