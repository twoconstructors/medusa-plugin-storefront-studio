import { type Size, sizeOf } from "./size"

const EXTENSION = 0x21
const FRAME = 0x2c
const END = 0x3b

export function isGif(file: Buffer): boolean {
  return /^GIF8[79]a$/.test(file.toString("latin1", 0, 6))
}

/** Reads the file up to its end mark; `null` when it is not whole. */
export function readGifSize(file: Buffer): Size | null {
  if (file.length < 13) {
    return null
  }
  let width = file.readUInt16LE(6)
  let height = file.readUInt16LE(8)
  let hasFrame = false
  let at = 13 + colorTableLength(file.readUInt8(10))

  while (at < file.length) {
    if (file[at] === END) {
      return hasFrame ? sizeOf(width, height) : null
    }
    if (file[at] === EXTENSION) {
      at = skipBlocks(file, at + 2)
    } else if (file[at] === FRAME && at + 10 <= file.length) {
      // Browsers make the image larger when its first frame does not fit.
      if (!hasFrame) {
        const right = file.readUInt16LE(at + 1) + file.readUInt16LE(at + 5)
        const bottom = file.readUInt16LE(at + 3) + file.readUInt16LE(at + 7)
        width = Math.max(width, right)
        height = Math.max(height, bottom)
      }
      hasFrame = true
      // One byte of settings stands between the colors and the pixels.
      at = skipBlocks(file, at + 10 + colorTableLength(file.readUInt8(at + 9)) + 1)
    } else {
      return null
    }
  }
  return null
}

function colorTableLength(flags: number): number {
  return flags & 0x80 ? 3 * 2 ** ((flags & 0x07) + 1) : 0
}

/** Data comes in blocks with their length in front; an empty one is the last. */
function skipBlocks(file: Buffer, start: number): number {
  let at = start
  while (at < file.length) {
    const length = file.readUInt8(at)
    at += 1 + length
    if (length === 0) {
      return at
    }
  }
  return file.length
}
