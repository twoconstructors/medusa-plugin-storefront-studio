import { LayoutTop, Text } from "@medusajs/icons"
import type { ComponentType } from "react"

/** A bar in a thumbnail: its place, its size, and whether it is a dark one. */
export type Bar = [
  x: number,
  y: number,
  width: number,
  height: number,
  dark?: boolean,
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
      [14, 26, 54, 8, true],
      [14, 40, 44, 4],
      [14, 54, 24, 9, true],
      [84, 14, 62, 60],
    ],
  },
  rich_text: {
    icon: Text,
    bars: [
      [30, 16, 60, 7, true],
      [30, 32, 100, 4],
      [30, 41, 94, 4],
      [30, 50, 98, 4],
      [30, 59, 60, 4],
    ],
  },
}

/** Whether it comes with the plugin, and not from the store's developer. */
export const isBuiltIn = (type: string): boolean =>
  Object.keys(PICTURES).includes(type)
