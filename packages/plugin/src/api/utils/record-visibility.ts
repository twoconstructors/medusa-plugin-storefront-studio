import type { MedusaStoreRequest } from "@medusajs/framework/http"
import type { DescribedRecord } from "../../definitions"
import { isThere } from "../../workflows/steps/existing-records"
import { describeCategories } from "./link-targets"
import { channelsOfProducts, isInChannels, isVisible } from "./product-visibility"

type Scope = MedusaStoreRequest["scope"]

/**
 * Whether visitors of these sales channels can see now what an entry describes. A
 * collection is visible as long as it is there, and a category while it and all
 * above it are active and not internal: Medusa gives neither a sales channel.
 */
export async function isRecordVisible(
  scope: Scope,
  record: DescribedRecord,
  channelIds: string[]
): Promise<boolean> {
  switch (record.kind) {
    case "product":
      return await isVisible(scope, record.id, channelIds)
    case "collection":
      return await isThere(scope, record)
    case "category": {
      const [category] = await describeCategories(scope, [record.id])
      return category !== undefined && category.isShown && category.isInShown
    }
  }
}

/**
 * Whether a preview may show what describes the record, which is written before
 * visitors can see it: it is there, and a product is in one of the channels.
 */
export async function isRecordPreviewable(
  scope: Scope,
  record: DescribedRecord,
  channelIds: string[]
): Promise<boolean> {
  return record.kind === "product"
    ? await isInChannels(scope, record.id, channelIds)
    : await isThere(scope, record)
}

/** The sales channels that the record is in. `null` for one that has none of its own. */
export async function channelsOfRecord(
  scope: Scope,
  { kind, id }: DescribedRecord
): Promise<string[] | null> {
  return kind === "product"
    ? ((await channelsOfProducts(scope, [id])).get(id) ?? [])
    : null
}
