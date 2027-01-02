import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import {
  contentTypes,
  type DraftContent,
  type FieldDefinition,
  type FieldValue,
} from "../../definitions"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../../modules/storefront-studio"

/**
 * The content that goes live, with what a publish adds to the draft's own fields: an
 * empty day gets the one of the version before, or else `today`, and the entries that
 * are gone are left out. `publishEntry` writes the same into the draft.
 */
export async function completeContent(
  container: MedusaContainer,
  { id, type }: { id: string; type: string },
  content: DraftContent,
  today: string
): Promise<DraftContent> {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const fields = { ...content.fields }
  for (const [name, field] of Object.entries(
    contentTypes.get(type)?.fields ?? {}
  )) {
    if (field.kind === "list") {
      continue
    }
    if (field.isPublishDay && fields[name] === "") {
      const before = (await service.findLastPublishedFields(id))?.[name]
      fields[name] = validDay(field, before) ?? dayOf(field, today)
    }
    const chosen = fields[name]
    if (
      field.kind === "entries" &&
      Array.isArray(chosen) &&
      chosen.length > 0
    ) {
      const ids = chosen.map(String)
      const known = new Set(
        (await service.listEntryTypes(ids)).flatMap((entry) =>
          entry.type === field.entryType ? [entry.id] : []
        )
      )
      fields[name] = ids.filter((id) => known.has(id))
    }
  }
  return { ...content, fields }
}

/** Code of the store can give anything as the day. */
function dayOf(field: FieldDefinition, today: string): FieldValue {
  const day = validDay(field, today)
  if (day === undefined) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      '`today` must be a day such as "2027-01-31".'
    )
  }
  return day
}

/** `undefined` for one that is empty or broken. */
function validDay(
  { parse }: FieldDefinition,
  value: unknown
): FieldValue | undefined {
  const parsed = parse(value ?? "")
  return "value" in parsed && parsed.value !== "" ? parsed.value : undefined
}
