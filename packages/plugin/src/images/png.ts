import { type Size, sizeOf } from "./size"

const SIGNATURE = Buffer.from("\x89PNG\r\n\x1a\n", "latin1")

/** The largest number that the format allows. */
const MAX = 2 ** 31 - 1

export function isPng(file: Buffer): boolean {
  return file.subarray(0, SIGNATURE.length).equals(SIGNATURE)
}

/** Reads the file up to its end chunk; `null` when it is not whole. */
export function readPngSize(file: Buffer): Size | null {
  let size: Size | null = null
  let hasPixels = false
  let at = SIGNATURE.length

  // A chunk is its length, its type, its data and a checksum.
  while (at + 12 <= file.length) {
    const length = file.readUInt32BE(at)
    const type = file.toString("latin1", at + 4, at + 8)
    const data = at + 8
    const end = data + length + 4
    if (end > file.length || !/^[A-Za-z]{4}$/.test(type)) {
      return null
    }
    if ((type === "IHDR") !== (size === null)) {
      return null
    }
    if (type === "IHDR") {
      const width = length === 13 ? file.readUInt32BE(data) : 0
      const height = length === 13 ? file.readUInt32BE(data + 4) : 0
      size = width <= MAX && height <= MAX ? sizeOf(width, height) : null
      if (!size) {
        return null
      }
    }
    if (type === "IDAT" && length > 0) {
      hasPixels = true
    }
    if (type === "IEND") {
      return length === 0 && hasPixels ? size : null
    }
    at = end
  }
  return null
}
