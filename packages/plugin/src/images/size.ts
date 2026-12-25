/** What a browser shows an image as, in pixels. */
export type Size = { width: number; height: number }

/** The size, or `null` when there is nothing to see. */
export function sizeOf(width: number, height: number): Size | null {
  return width > 0 && height > 0 ? { width, height } : null
}
