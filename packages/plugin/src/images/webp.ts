import { type Size, sizeOf } from "./size"

type Chunk = { type: string; data: Buffer }

const ANIMATED = 0x02

export function isWebp(file: Buffer): boolean {
  return (
    file.toString("latin1", 0, 4) === "RIFF" &&
    file.toString("latin1", 8, 12) === "WEBP"
  )
}

/** Reads all chunks of the file; `null` when it is not whole. */
export function readWebpSize(file: Buffer): Size | null {
  const end = 8 + file.readUInt32LE(4)
  if (end > file.length) {
    return null
  }
  let size: Size | null = null
  let isAnimated = false
  let hasPixels = false

  for (const chunk of chunksOf(file.subarray(12, end))) {
    if (!chunk) {
      return null
    }
    if (!size) {
      const isExtended = chunk.type === "VP8X"
      size = isExtended ? readCanvasSize(chunk.data) : readPixelsSize(chunk)
      if (!size) {
        return null
      }
      isAnimated = isExtended && (chunk.data.readUInt8(0) & ANIMATED) !== 0
      hasPixels = !isExtended
    } else if (isAnimated && chunk.type === "ANMF") {
      if (!isFrameOf(size, chunk.data)) {
        return null
      }
      hasPixels = true
    } else if (!isAnimated && !hasPixels && isPixels(chunk)) {
      if (!isSame(readPixelsSize(chunk), size)) {
        return null
      }
      hasPixels = true
    }
  }
  return hasPixels ? size : null
}

/**
 * The chunks one by one, and `null` in place of one that is not whole. They are
 * not kept: a file of 20 MB can have millions of empty ones.
 */
function* chunksOf(file: Buffer): Generator<Chunk | null> {
  let at = 0
  while (at < file.length) {
    if (at + 8 > file.length) {
      yield null
      return
    }
    const length = file.readUInt32LE(at + 4)
    const data = at + 8
    // A chunk of an odd length is followed by one empty byte.
    const next = data + length + (length % 2)
    if (next > file.length) {
      yield null
      return
    }
    yield {
      type: file.toString("latin1", at, at + 4),
      data: file.subarray(data, data + length),
    }
    at = next
  }
}

function readCanvasSize(data: Buffer): Size | null {
  return data.length < 10
    ? null
    : { width: data.readUIntLE(4, 3) + 1, height: data.readUIntLE(7, 3) + 1 }
}

/** Whether a frame is whole and lies inside the canvas. */
function isFrameOf(canvas: Size, data: Buffer): boolean {
  if (data.length < 16) {
    return false
  }
  const x = data.readUIntLE(0, 3) * 2
  const y = data.readUIntLE(3, 3) * 2
  const width = data.readUIntLE(6, 3) + 1
  const height = data.readUIntLE(9, 3) + 1
  if (x + width > canvas.width || y + height > canvas.height) {
    return false
  }
  let hasPixels = false
  for (const chunk of chunksOf(data.subarray(16))) {
    if (!chunk) {
      return false
    }
    if (!hasPixels && isPixels(chunk)) {
      if (!isSame(readPixelsSize(chunk), { width, height })) {
        return false
      }
      hasPixels = true
    }
  }
  return hasPixels
}

function isPixels({ type }: Chunk): boolean {
  return type === "VP8 " || type === "VP8L"
}

function isSame(size: Size | null, expected: Size): boolean {
  return size?.width === expected.width && size.height === expected.height
}

function readPixelsSize({ type, data }: Chunk): Size | null {
  if (type === "VP8L") {
    return readLosslessSize(data)
  }
  return type === "VP8 " ? readLossySize(data) : null
}

function readLossySize(data: Buffer): Size | null {
  if (data.length < 10 || data.readUIntBE(3, 3) !== 0x9d012a) {
    return null
  }
  const header = data.readUIntLE(0, 3)
  const isKeyFrame = (header & 1) === 0
  const isShown = ((header >> 4) & 1) === 1
  const firstPartLength = header >> 5
  return isKeyFrame && isShown && firstPartLength < data.length
    ? sizeOf(data.readUInt16LE(6) & 0x3fff, data.readUInt16LE(8) & 0x3fff)
    : null
}

function readLosslessSize(data: Buffer): Size | null {
  if (data.length < 5 || data[0] !== 0x2f) {
    return null
  }
  const header = data.readUInt32LE(1)
  const version = header >>> 29
  return version === 0
    ? { width: (header & 0x3fff) + 1, height: ((header >>> 14) & 0x3fff) + 1 }
    : null
}
