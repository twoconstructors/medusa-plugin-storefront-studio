import {
  CursorArrowRays,
  Envelope,
  GridLayout,
  LayoutLeftRight,
  LayoutTop,
  QuestionMarkCircle,
  Text,
} from "@medusajs/icons"
import type { ComponentType } from "react"

/** A bar in a thumbnail: its place, its size, and its shade if it has another. */
export type Bar = [
  x: number,
  y: number,
  width: number,
  height: number,
  shade?: "dark" | "pale",
]

type Picture = { icon: ComponentType; bars: Bar[] }

/**
 * Of the plugin's own blocks, every one of them. Their texts are in their
 * definitions.
 */
export const PICTURES: Record<string, Picture> = {
  hero: {
    icon: LayoutTop,
    bars: [
      [14, 26, 54, 8, "dark"],
      [14, 40, 44, 4],
      [14, 54, 24, 9, "dark"],
      [84, 14, 62, 60],
    ],
  },
  product_grid: {
    icon: GridLayout,
    bars: [
      [14, 12, 40, 6],
      [14, 26, 40, 34, "pale"],
      [14, 65, 26, 4],
      [60, 26, 40, 34, "pale"],
      [60, 65, 26, 4],
      [106, 26, 40, 34, "pale"],
      [106, 65, 26, 4],
    ],
  },
  image_with_text: {
    icon: LayoutLeftRight,
    bars: [
      [14, 16, 60, 56],
      [86, 26, 50, 6, "dark"],
      [86, 40, 58, 4],
      [86, 48, 54, 4],
      [86, 56, 40, 4],
    ],
  },
  rich_text: {
    icon: Text,
    bars: [
      [30, 16, 60, 7, "dark"],
      [30, 32, 100, 4],
      [30, 41, 94, 4],
      [30, 50, 98, 4],
      [30, 59, 60, 4],
    ],
  },
  faq: {
    icon: QuestionMarkCircle,
    bars: [
      [22, 16, 70, 5],
      [132, 17, 8, 3],
      [22, 28, 118, 1, "pale"],
      [22, 36, 84, 5],
      [132, 37, 8, 3],
      [22, 48, 118, 1, "pale"],
      [22, 56, 60, 5],
      [132, 57, 8, 3],
      [22, 68, 118, 1, "pale"],
    ],
  },
  contact_form: {
    icon: Envelope,
    bars: [
      [40, 12, 50, 6, "dark"],
      [40, 24, 80, 10, "pale"],
      [40, 38, 80, 10, "pale"],
      [40, 52, 80, 16, "pale"],
      [40, 73, 24, 7, "dark"],
    ],
  },
  call_to_action: {
    icon: CursorArrowRays,
    bars: [
      [14, 20, 132, 48, "pale"],
      [48, 30, 64, 6, "dark"],
      [56, 41, 48, 4],
      [66, 52, 28, 9, "dark"],
    ],
  },
}

/** Whether it comes with the plugin, and not from the store's developer. */
export const isBuiltIn = (type: string): boolean =>
  Object.keys(PICTURES).includes(type)

/** Not what every object has, such as for a block that is called "constructor". */
export const pictureOf = (type: string): Picture | undefined =>
  isBuiltIn(type) ? PICTURES[type] : undefined
