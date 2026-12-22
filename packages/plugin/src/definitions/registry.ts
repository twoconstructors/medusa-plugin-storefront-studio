import { heroBlock } from "./blocks/hero"
import { richTextBlock } from "./blocks/rich-text"
import { pageType } from "./content-types/page"
import type { Definition } from "./define"

const byType = (definitions: Definition[]): ReadonlyMap<string, Definition> =>
  new Map(definitions.map((definition) => [definition.type, definition]))

export const contentTypes = byType([pageType])

export const blockTypes = byType([heroBlock, richTextBlock])
