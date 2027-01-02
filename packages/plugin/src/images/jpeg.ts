import { type Size, sizeOf } from "./size"

const END_OF_IMAGE = 0xd9
const START_OF_SCAN = 0xda
const EXIF_SEGMENT = 0xe1

/** Baseline, extended and progressive: the kinds that browsers show. */
const FRAMES = [0xc0, 0xc1, 0xc2]
const OTHER_FRAMES = [
  0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]

const EXIF = Buffer.from("Exif\0", "latin1")
const ORIENTATION = 0x0112

export function isJpeg(file: Buffer): boolean {
  return file[0] === 0xff && file[1] === 0xd8 && file[2] === 0xff
}

/** Reads the file up to its end marker; `null` when it is not whole. */
export function readJpegSize(file: Buffer): Size | null {
  let size: Size | null = null
  let isTurned: boolean | null = null
  let hasScan = false
  let at = 2

  while (at + 2 <= file.length) {
    const marker = file.readUInt8(at + 1)
    if (file[at] !== 0xff) {
      return null
    }
    if (marker === 0xff) {
      at += 1
      continue
    }
    if (marker === END_OF_IMAGE) {
      if (!size || !hasScan) {
        return null
      }
      return isTurned ? { width: size.height, height: size.width } : size
    }
    // The markers without a length have no place between segments.
    const hasLength = marker >= 0xc0 && (marker < 0xd0 || marker > 0xd8)
    if (!hasLength || at + 4 > file.length) {
      return null
    }
    const length = file.readUInt16BE(at + 2)
    const end = at + 2 + length
    if (length < 2 || end > file.length || OTHER_FRAMES.includes(marker)) {
      return null
    }
    const segment = file.subarray(at + 4, end)
    at = end

    if (FRAMES.includes(marker)) {
      size = size ? null : readFrame(segment)
      if (!size) {
        return null
      }
    } else if (marker === START_OF_SCAN) {
      if (!size || segment.length !== 4 + 2 * (segment[0] ?? 0)) {
        return null
      }
      hasScan = true
      at = findScanEnd(file, end)
    } else if (
      marker === EXIF_SEGMENT &&
      isTurned === null &&
      segment.subarray(0, EXIF.length).equals(EXIF)
    ) {
      isTurned = readIsTurned(segment.subarray(6))
    }
  }
  return null
}

function readFrame(segment: Buffer): Size | null {
  if (segment.length < 6 || segment[0] !== 8) {
    return null
  }
  const parts = segment.readUInt8(5)
  return [1, 3, 4].includes(parts) && segment.length === 6 + 3 * parts
    ? sizeOf(segment.readUInt16BE(3), segment.readUInt16BE(1))
    : null
}

/** The next marker that is not part of the pixels, or the end of the file. */
function findScanEnd(file: Buffer, start: number): number {
  let at = file.indexOf(0xff, start)
  while (at !== -1 && at + 1 < file.length) {
    const next = file.readUInt8(at + 1)
    const isPixels = next === 0 || (next >= 0xd0 && next <= 0xd7)
    if (!isPixels && next !== 0xff) {
      return at
    }
    at = file.indexOf(0xff, at + 1)
  }
  return file.length
}

/**
 * Whether the camera was held on its side, so that a browser swaps the width
 * and the height. Damaged Exif data is ignored, as a browser does.
 */
function readIsTurned(tiff: Buffer): boolean {
  const order = tiff.toString("latin1", 0, 4)
  const isLittle = order === "II*\0"
  if (tiff.length < 8 || (!isLittle && order !== "MM\0*")) {
    return false
  }
  const short = (at: number) =>
    isLittle ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at)
  const long = (at: number) =>
    isLittle ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at)

  const start = long(4)
  const count = start + 2 <= tiff.length ? short(start) : 0
  for (let index = 0; index < count; index++) {
    const entry = start + 2 + index * 12
    if (entry + 12 > tiff.length) {
      return false
    }
    if (short(entry) === ORIENTATION) {
      const value = short(entry + 8)
      const isOneShort = short(entry + 2) === 3 && long(entry + 4) === 1
      return isOneShort && value >= 5 && value <= 8
    }
  }
  return false
}
