import { contentTypes, itemsIn, type StoredContent } from "../../../definitions"

/** The parts of content that have blocks and items of lists. */
export type ContentWithIds = Pick<StoredContent, "fields" | "blocks">

/**
 * The content of a version, with the columns that repeat a part of it, so that lists
 * and checks over many versions need not read the content of each. Write a version's
 * content only with this.
 */
export function withColumns<Content extends StoredContent>(
  type: string,
  content: Content
) {
  const { title, slug, sales_channel_ids = null } = content
  return {
    title,
    slug,
    sales_channel_ids,
    date: publishDayOf(type, content),
    entry_ids: entryIdsIn(type, content),
    block_ids: [...pathsById(content).keys()],
    content,
  }
}

/** The day that a post has, or `null` before its first publish. */
function publishDayOf(type: string, { fields }: ContentWithIds): string | null {
  for (const [name, field] of Object.entries(
    contentTypes.get(type)?.fields ?? {}
  )) {
    const day = fields[name]
    if (field.kind === "date" && field.isPublishDay && day) {
      return String(day)
    }
  }
  return null
}

/** The ids of the entries that its own fields name, such as a post's categories. */
function entryIdsIn(type: string, { fields }: ContentWithIds): string[] {
  const ids = Object.entries(contentTypes.get(type)?.fields ?? {}).flatMap(
    ([name, { kind }]) => {
      const named = fields[name]
      return kind === "entries" && Array.isArray(named) ? named.map(String) : []
    }
  )
  return [...new Set(ids)]
}

/** The path to each block and each item of a list that has an id. */
export function pathsById(content: ContentWithIds): Map<string, string> {
  const paths = new Map<string, string>()
  const addItems = (
    owner: Pick<StoredContent, "fields">,
    ownerPath: string
  ) => {
    for (const { item, path } of itemsIn(owner, ownerPath)) {
      if (item.id !== undefined) {
        paths.set(item.id, path)
      }
    }
  }
  addItems(content, "")
  content.blocks.forEach((block, index) => {
    const blockPath = `blocks.${block.id ?? index}`
    if (block.id !== undefined) {
      paths.set(block.id, blockPath)
    }
    addItems(block, blockPath)
  })
  return paths
}
