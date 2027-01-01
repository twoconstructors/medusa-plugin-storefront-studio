/** The key that names the record which an entry describes, for each kind of it. */
export const RECORD_KEYS = {
  product: "product_id",
  collection: "collection_id",
  category: "category_id",
} as const

/** The kinds of Medusa's records that entries can describe. */
export type RecordKind = keyof typeof RECORD_KEYS
export type RecordKey = (typeof RECORD_KEYS)[RecordKind]

export const recordKinds = Object.keys(RECORD_KEYS) as RecordKind[]

export const isRecordKind = (type: string): type is RecordKind =>
  (recordKinds as string[]).includes(type)

/** The record that an entry describes. All are `null` for one that describes none. */
export type RecordIds = Record<RecordKey, string | null>

export type DescribedRecord = { kind: RecordKind; id: string }

/** `null` for the kind and the id of an entry that describes nothing. */
export function toRecordIds(
  kind: RecordKind | undefined,
  id: string | null
): RecordIds {
  const idOf = (key: RecordKey) =>
    kind !== undefined && RECORD_KEYS[kind] === key ? id : null
  return {
    product_id: idOf("product_id"),
    collection_id: idOf("collection_id"),
    category_id: idOf("category_id"),
  }
}

/** The record that these keys name, if any. */
export function recordIn(ids: RecordIds): DescribedRecord | null {
  for (const kind of recordKinds) {
    const id = ids[RECORD_KEYS[kind]]
    if (id !== null) {
      return { kind, id }
    }
  }
  return null
}

/** Only these keys of something that has others too, such as an entry. */
export const pickRecordIds = ({
  product_id,
  collection_id,
  category_id,
}: RecordIds): RecordIds => ({ product_id, collection_id, category_id })
