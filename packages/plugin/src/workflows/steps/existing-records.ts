import type { MedusaContainer } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import type { RecordKind } from "../../definitions"

/** The ones of these records that exist in Medusa, whatever their status. */
export async function existingRecords(
  container: MedusaContainer,
  kind: RecordKind,
  ids: string[]
): Promise<Set<string>> {
  if (ids.length === 0) {
    return new Set()
  }
  const service = container.resolve(Modules.PRODUCT)
  const filters = { id: ids }
  const config = { select: ["id" as const], take: ids.length }
  const list: Record<RecordKind, () => Promise<{ id: string }[]>> = {
    product: () => service.listProducts(filters, config),
    collection: () => service.listProductCollections(filters, config),
    category: () => service.listProductCategories(filters, config),
  }
  return new Set((await list[kind]()).map(({ id }) => id))
}

export async function isThere(
  container: MedusaContainer,
  { kind, id }: { kind: RecordKind; id: string }
): Promise<boolean> {
  return (await existingRecords(container, kind, [id])).has(id)
}
