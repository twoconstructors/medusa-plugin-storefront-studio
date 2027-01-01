import { Component } from "@medusajs/icons"
import { isBuiltIn, PICTURES, type Bar as BarOf } from "../lib/block-pictures"

/** The icon of a block, which is the same for all that a store adds. */
export const BlockIcon = ({ type }: { type: string }) => (
  <span aria-hidden className="sfs-block-icon text-ui-fg-subtle rounded-md">
    <TypeIcon type={type} />
  </span>
)

/** The same without a box around it, such as in a line of text. */
export const TypeIcon = ({ type }: { type: string }) => {
  const Icon = isBuiltIn(type) ? PICTURES[type].icon : Component
  return <Icon />
}

/** A small drawing of what a block looks like in a page. */
export const BlockThumbnail = ({ type }: { type: string }) => (
  <svg aria-hidden viewBox="0 0 160 88" className="sfs-thumbnail">
    {isBuiltIn(type) ? (
      PICTURES[type].bars.map((bar, index) => <Bar key={index} bar={bar} />)
    ) : (
      <>
        <rect x={30} y={20} width={100} height={48} rx={2} opacity={0.25} />
        <Bar bar={[52, 34, 56, 5, "dark"]} />
        <Bar bar={[60, 46, 40, 4]} />
      </>
    )}
  </svg>
)

const OPACITY = { dark: 1, pale: 0.4 }

const Bar = ({ bar: [x, y, width, height, shade] }: { bar: BarOf }) => (
  <rect
    x={x}
    y={y}
    width={width}
    height={height}
    rx={2}
    opacity={shade ? OPACITY[shade] : 0.6}
  />
)
