import { Component, LayoutTop, Text } from "@medusajs/icons"
import type { ComponentType } from "react"

/** A bar in a thumbnail: its place, its size, and whether it is a dark one. */
type Bar = [x: number, y: number, width: number, height: number, dark?: boolean]

type Picture = { icon: ComponentType; bars: Bar[] }

/** Of the plugin's own blocks. Their texts are in their definitions. */
const PICTURES: Record<string, Picture> = {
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

/** The icon of a block, which is the same for all that a store adds. */
export const BlockIcon = ({ type }: { type: string }) => {
  const Icon = isBuiltIn(type) ? PICTURES[type].icon : Component
  return (
    <span aria-hidden className="sfs-block-icon text-ui-fg-subtle rounded-md">
      <Icon />
    </span>
  )
}

/** A small drawing of what a block looks like in a page. */
export const BlockThumbnail = ({ type }: { type: string }) => (
  <svg aria-hidden viewBox="0 0 160 88" className="sfs-thumbnail">
    {isBuiltIn(type) ? (
      PICTURES[type].bars.map((bar, index) => <Bar key={index} bar={bar} />)
    ) : (
      <>
        <rect x={30} y={20} width={100} height={48} rx={2} opacity={0.25} />
        <Bar bar={[52, 34, 56, 5, true]} />
        <Bar bar={[60, 46, 40, 4]} />
      </>
    )}
  </svg>
)

const Bar = ({ bar: [x, y, width, height, isDark] }: { bar: Bar }) => (
  <rect
    x={x}
    y={y}
    width={width}
    height={height}
    rx={2}
    opacity={isDark ? 1 : 0.6}
  />
)
