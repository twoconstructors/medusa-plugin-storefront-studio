import { isGif, readGifSize } from "./gif"
import { isJpeg, readJpegSize } from "./jpeg"
import { isPng, readPngSize } from "./png"
import type { Size } from "./size"
import { hasSvgRoot, readSvg } from "./svg"
import { isWebp, readWebpSize } from "./webp"

export type ImageType =
  | "image/jpeg"
  | "image/png"
  | "image/webp"
  | "image/gif"
  | "image/svg+xml"

/**
 * An image as a browser shows it. The width and the height are `null`, both of
 * them, for an SVG that does not state them.
 */
export type ImageFile = {
  type: ImageType
  width: number | null
  height: number | null
}

export type ImageProblem = {
  code: "unsupported_image" | "unsafe_svg"
  message: string
}

const FORMATS: {
  type: ImageType
  matches: (file: Buffer) => boolean
  readSize: (file: Buffer) => Size | null
}[] = [
  { type: "image/jpeg", matches: isJpeg, readSize: readJpegSize },
  { type: "image/png", matches: isPng, readSize: readPngSize },
  { type: "image/webp", matches: isWebp, readSize: readWebpSize },
  { type: "image/gif", matches: isGif, readSize: readGifSize },
]

const UNSUPPORTED: ImageProblem = {
  code: "unsupported_image",
  message: "The file is not a whole JPG, PNG, WebP, GIF or SVG image.",
}

/**
 * Tells from the bytes alone what an image is, or why it is refused. It reads
 * the file to its end, so one that is cut off is refused, but it does not
 * decode the pixels.
 */
export function readImageFile(
  bytes: Uint8Array
): { image: ImageFile } | { problem: ImageProblem } {
  const file = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  const format = FORMATS.find(({ matches }) => matches(file))
  if (format) {
    const size = format.readSize(file)
    return size
      ? { image: { type: format.type, ...size } }
      : { problem: UNSUPPORTED }
  }

  const text = decodeUtf8(file)
  if (text === null) {
    // Drops what UTF-16 puts between the letters, to name the right problem.
    const letters = file.toString("latin1").replace(/[\0\u00fe\u00ff]/g, "")
    return hasSvgRoot(letters)
      ? { problem: { code: "unsafe_svg", message: "An SVG must be in UTF-8." } }
      : { problem: UNSUPPORTED }
  }
  if (!hasSvgRoot(text)) {
    return { problem: UNSUPPORTED }
  }
  const svg = readSvg(text)
  return "message" in svg
    ? { problem: { code: "unsafe_svg", message: svg.message } }
    : { image: { type: "image/svg+xml", ...svg } }
}

function decodeUtf8(file: Buffer): string | null {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(file)
  } catch {
    return null
  }
}
