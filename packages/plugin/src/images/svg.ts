import { type SaxesAttributeNS, SaxesParser, type SaxesTagNS } from "saxes"

import type { Size } from "./size"
import {
  ATTRIBUTES,
  ELEMENTS,
  FREE_ATTRIBUTE,
  FREE_ATTRIBUTES,
  NOTES,
  SVG,
  XLINK,
  XLINK_ATTRIBUTES,
  XML,
  XML_ATTRIBUTES,
  XMLNS,
} from "./svg-allowed"
import { findUnsafeCss } from "./svg-css"

export type SvgSize = Size | { width: null; height: null }

/** Deeper than drawings get; the parser slows down with every level. */
const MAX_DEPTH = 100

/** Far more than an element gets; the parser keeps all of one element's. */
const MAX_ATTRIBUTES = 1000

/** What a browser takes one of each to be, in pixels. */
const UNITS = new Map([
  ["", 1],
  ["px", 1],
  ["in", 96],
  ["cm", 96 / 2.54],
  ["mm", 96 / 25.4],
  ["q", 96 / 101.6],
  ["pt", 96 / 72],
  ["pc", 16],
])

/** The largest size that a PNG can have too. */
const MAX_LENGTH = 2 ** 31 - 1

class SvgError extends Error {}

/**
 * Whether the first element is an `svg`. It only chooses between the reasons
 * for a refusal; `readSvg` decides what is accepted.
 */
export function hasSvgRoot(text: string): boolean {
  let at = 0
  for (;;) {
    while (at < text.length && " \t\r\n".includes(text.charAt(at))) {
      at += 1
    }
    if (text.startsWith("<!--", at)) {
      at = findEnd(text, "-->", at)
    } else if (text.startsWith("<?", at)) {
      at = findEnd(text, "?>", at)
    } else if (text.startsWith("<!", at)) {
      const end = findEnd(text, ">", at)
      const hasEntities = text.slice(at, end).includes("[")
      at = hasEntities ? findEnd(text, ">", findEnd(text, "]", at)) : end
    } else {
      return /^<([\w.-]+:)?svg[\s/>]/.test(text.slice(at, at + 100))
    }
  }
}

/** Where the text goes on after `mark`; its end when there is none. */
function findEnd(text: string, mark: string, from: number): number {
  const at = text.indexOf(mark, from)
  return at === -1 ? text.length : at + mark.length
}

/**
 * Compares the whole file with the list of allowed parts, and returns its size
 * or the first part that is refused. Nothing is ever removed from it.
 */
export function readSvg(text: string): SvgSize | { message: string } {
  const parser = new SaxesParser({ xmlns: true, position: false })
  let size: SvgSize | null = null
  let depth = 0
  let attributeCount = 0
  /** The text of the `style` element that is open. */
  let css: string | null = null

  parser.on("error", () => {
    throw new SvgError("The SVG is not valid XML.")
  })
  parser.on("xmldecl", ({ version, encoding }) => {
    if (version !== "1.0") {
      throw new SvgError("An SVG must be in XML 1.0.")
    }
    if (encoding !== undefined && encoding.toLowerCase() !== "utf-8") {
      throw new SvgError("An SVG must be in UTF-8.")
    }
  })
  parser.on("doctype", () => {
    throw new SvgError("An SVG must not have a document type.")
  })
  parser.on("processinginstruction", () => {
    throw new SvgError("An SVG must not have processing instructions.")
  })
  // Comes for each attribute, before the element is read to its end.
  parser.on("attribute", () => {
    attributeCount += 1
    if (attributeCount > MAX_ATTRIBUTES) {
      throw new SvgError("An element of the SVG has too many attributes.")
    }
  })
  parser.on("opentag", (tag) => {
    attributeCount = 0
    depth += 1
    if (depth > MAX_DEPTH) {
      throw new SvgError("The SVG is nested too deeply.")
    }
    if (css !== null) {
      throw new SvgError("A style in an SVG must contain only text.")
    }
    checkElement(tag)
    if (size === null) {
      if (tag.uri !== SVG || tag.local !== "svg") {
        throw new SvgError("The first element of an SVG must be <svg>.")
      }
      size = readSize(tag)
    }
    if (tag.uri === SVG && tag.local === "style") {
      css = ""
    }
  })
  const addText = (part: string) => {
    if (css !== null) {
      css += part
    }
  }
  parser.on("text", addText)
  parser.on("cdata", addText)
  parser.on("closetag", () => {
    depth -= 1
    if (css !== null) {
      checkCss(css)
      css = null
    }
  })

  try {
    parser.write(text).close()
  } catch (error) {
    if (error instanceof SvgError) {
      return { message: error.message }
    }
    throw error
  }
  return size ?? { message: "The SVG is empty." }
}

function checkElement(tag: SaxesTagNS): void {
  const isNote = NOTES.has(tag.uri)
  if (!isNote && !(tag.uri === SVG && ELEMENTS.has(tag.local))) {
    throw notAllowed(`<${tag.name}>`)
  }
  for (const attribute of Object.values(tag.attributes)) {
    checkAttribute(tag, attribute, isNote)
  }
}

function checkAttribute(
  tag: SaxesTagNS,
  { name, local, uri, value }: SaxesAttributeNS,
  isOnNote: boolean
): void {
  if (uri === XMLNS || NOTES.has(uri)) {
    return
  }
  if (uri === XML && XML_ATTRIBUTES.has(local)) {
    return
  }
  if (local === "href" && (uri === "" || uri === XLINK)) {
    const isOwn = /^#\S*$/.test(value)
    if (!isOwn && !(tag.local === "image" && isEmbeddedImage(value))) {
      throw new SvgError("An SVG must not have an address outside the file.")
    }
    return
  }
  if (uri === XLINK && XLINK_ATTRIBUTES.has(local)) {
    return
  }
  if (uri !== "") {
    throw notAllowed(name)
  }
  // A drawing program's own elements have settings of any name.
  if (isOnNote && !/^on/i.test(name)) {
    return
  }
  if (FREE_ATTRIBUTES.has(name) || FREE_ATTRIBUTE.test(name)) {
    return
  }
  if (!ATTRIBUTES.has(name)) {
    throw notAllowed(name)
  }
  checkCss(value)
}

/**
 * A photo that is part of the drawing. Its label is believed and its bytes are
 * not read. Another SVG would need its own check.
 */
function isEmbeddedImage(address: string): boolean {
  const start = /^data:image\/(png|jpe?g|gif|webp);base64,/.exec(address)
  return (
    start !== null && !/[^\w+/=\s]/.test(address.slice(start[0].length))
  )
}

function checkCss(css: string): void {
  const unsafe = findUnsafeCss(css)
  if (unsafe !== null) {
    throw notAllowed(unsafe)
  }
}

function notAllowed(part: string): SvgError {
  const name = part.length > 60 ? `${part.slice(0, 60)}…` : part
  return new SvgError(`An SVG must not contain ${name}.`)
}

/**
 * A browser works out a missing side from the other one and the `viewBox`. The
 * `viewBox` alone states only the proportions. A `width` or `height` in CSS is
 * left out, because Chromium does not count it for the size of an image.
 */
function readSize({ attributes }: SaxesTagNS): SvgSize {
  const width = readLength(attributes.width?.value)
  const height = readLength(attributes.height?.value)
  const ratio = readRatio(attributes.viewBox?.value)

  if (width !== null && height !== null) {
    return toPixels(width, height)
  }
  if (width !== null && ratio !== null) {
    return toPixels(width, width / ratio)
  }
  if (height !== null && ratio !== null) {
    return toPixels(height * ratio, height)
  }
  return { width: null, height: null }
}

function toPixels(width: number, height: number): SvgSize {
  return Math.max(width, height) <= MAX_LENGTH
    ? {
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height)),
      }
    : { width: null, height: null }
}

/** Pixels; `null` for none, and for one that depends on the page, like `50%`. */
function readLength(value = ""): number | null {
  const [, number, unit = ""] =
    /^\s*\+?(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)([a-z]*)\s*$/i.exec(
      value
    ) ?? []
  const pixels = Number(number) * (UNITS.get(unit.toLowerCase()) ?? NaN)
  return pixels > 0 ? pixels : null
}

function readRatio(value = ""): number | null {
  const [, , width = NaN, height = NaN] = value
    .trim()
    .split(/[\s,]+/, 5)
    .map(Number)
  return width > 0 && height > 0 ? width / height : null
}
