import type { ContentTypeDefinition } from "../define"
import { field } from "../fields"

/** The links in one place of a storefront, for one sales channel or all others. */
export const menuType: ContentTypeDefinition = {
  type: "menu",
  label: "Menu",
  model: "StorefrontStudioMenu",
  isAddressed: false,
  isNamed: true,
  hasBlocks: false,
  role: "menu",
  hasPlaces: true,
  canLoseDefault: true,
  fields: {
    items: {
      ...field.list({
        itemLabel: "Item",
        model: "StorefrontStudioMenuItem",
        fields: {
          /** Without one, the item has the name of what its link leads to. */
          label: { ...field.text({ required: true }), nameOf: "link" },
          /** Without one, the item is a heading. */
          link: field.link(),
          /** An item is below the nearest one before it with a smaller depth. */
          depth: field.number({ min: 0, max: 2, default: 0 }),
        },
      }),
      depthField: "depth",
    },
  },
}
