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
  const chunks = end <= file.length ? readChunks(file.subarray(12, end)) : null
  const first = chunks?.[0]
  if (!chunks || !first) {
    return null
  }
  if (first.type !== "VP8X") {
    return readPixelsSize(first)
  }
  if (first.data.length < 10) {
    return null
  }
  const canvas = {
    width: first.data.readUIntLE(4, 3) + 1,
    height: first.data.readUIntLE(7, 3) + 1,
  }
  const isWhole =
    first.data[0] & ANIMATED
      ? hasFrames(chunks, canvas)
      : hasPixels(chunks, canvas)
  return isWhole ? canvas : null
}

function readChunks(file: Buffer): Chunk[] | null {
  const chunks: Chunk[] = []
  let at = 0
  while (at < file.length) {
    if (at + 8 > file.length) {
      return null
    }
    const length = file.readUInt32LE(at + 4)
    const data = at + 8
    // A chunk of an odd length is followed by one empty byte.
    const next = data + length + (length % 2)
    if (next > file.length) {
      return null
    }
    chunks.push({
      type: file.toString("latin1", at, at + 4),
      data: file.subarray(data, data + length),
    })
    at = next
  }
  return chunks
}

function hasFrames(chunks: Chunk[], canvas: Size): boolean {
  const frames = chunks.filter(({ type }) => type === "ANMF")
  return (
    frames.length > 0 &&
    frames.every(({ data }) => {
      if (data.length < 16) {
        return false
      }
      const x = data.readUIntLE(0, 3) * 2
      const y = data.readUIntLE(3, 3) * 2
      const width = data.readUIntLE(6, 3) + 1
      const height = data.readUIntLE(9, 3) + 1
      const parts = readChunks(data.subarray(16))
      return (
        x + width <= canvas.width &&
        y + height <= canvas.height &&
        parts !== null &&
        hasPixels(parts, { width, height })
      )
    })
  )
}

function hasPixels(chunks: Chunk[], expected: Size): boolean {
  const pixels = chunks.find(({ type }) => type === "VP8 " || type === "VP8L")
  const size = pixels ? readPixelsSize(pixels) : null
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
