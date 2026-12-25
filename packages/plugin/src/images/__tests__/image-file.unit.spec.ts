import { readImageFile } from "../image-file"

const UNSUPPORTED = {
  problem: { code: "unsupported_image", message: expect.any(String) },
}

const text = (value: string) => Buffer.from(value, "latin1")

/** `value` in `length` bytes, the highest first. */
function big(value: number, length: number): Buffer {
  const bytes = Buffer.alloc(length)
  bytes.writeUIntBE(value, 0, length)
  return bytes
}

/** `value` in `length` bytes, the lowest first. */
function little(value: number, length: number): Buffer {
  const bytes = Buffer.alloc(length)
  bytes.writeUIntLE(value, 0, length)
  return bytes
}

// PNG

function pngChunk(type: string, data: Buffer): Buffer {
  return Buffer.concat([big(data.length, 4), text(type), data, big(0, 4)])
}

function png(width: number, height: number, ...rest: Buffer[]): Buffer {
  const header = Buffer.concat([
    big(width, 4),
    big(height, 4),
    Buffer.from([8, 6, 0, 0, 0]),
  ])
  return Buffer.concat([
    text("\x89PNG\r\n\x1a\n"),
    pngChunk("IHDR", header),
    ...(rest.length > 0
      ? rest
      : [
          pngChunk("tEXt", text("Title\0A photo")),
          pngChunk("IDAT", Buffer.alloc(9, 1)),
          pngChunk("IEND", Buffer.alloc(0)),
        ]),
  ])
}

// JPG

function segment(marker: number, data: Buffer): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, marker]),
    big(data.length + 2, 2),
    data,
  ])
}

function frame(width: number, height: number, marker = 0xc0): Buffer {
  return segment(
    marker,
    Buffer.concat([
      Buffer.from([8]),
      big(height, 2),
      big(width, 2),
      Buffer.from([3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]),
    ])
  )
}

/** Pixels with an escaped 0xff and a restart mark, which do not end them. */
const SCAN = Buffer.concat([
  segment(0xda, Buffer.from([3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0])),
  Buffer.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]),
])

function exif(orientation: number, isLittle = false): Buffer {
  const number = isLittle ? little : big
  const entry = (tag: number, value: number) =>
    Buffer.concat([
      number(tag, 2),
      number(3, 2),
      number(1, 4),
      number(value, 2),
      number(0, 2),
    ])
  return segment(
    0xe1,
    Buffer.concat([
      text("Exif\0\0"),
      text(isLittle ? "II*\0" : "MM\0*"),
      number(8, 4),
      number(2, 2),
      entry(0x0100, 7),
      entry(0x0112, orientation),
      number(0, 4),
    ])
  )
}

function jpeg(...segments: Buffer[]): Buffer {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    ...segments,
    Buffer.from([0xff, 0xd9]),
  ])
}

const JFIF = segment(0xe0, text("JFIF\0\x01\x01\0\0\x01\0\x01\0\0"))

// GIF

const GIF_PIXELS = Buffer.from([2, 2, 0x4c, 0x01, 0])
const GIF_DELAY = Buffer.from([0x21, 0xf9, 4, 0, 10, 0, 0, 0])
const GIF_LOOP = Buffer.concat([
  Buffer.from([0x21, 0xff, 11]),
  text("NETSCAPE2.0"),
  Buffer.from([3, 1, 0, 0, 0]),
])

function gifFrame(width: number, height: number, hasColors = false): Buffer {
  return Buffer.concat([
    Buffer.from([0x2c, 0, 0, 0, 0]),
    little(width, 2),
    little(height, 2),
    Buffer.from([hasColors ? 0x80 : 0]),
    Buffer.alloc(hasColors ? 6 : 0, 0x3b),
    GIF_PIXELS,
  ])
}

function gif(width: number, height: number, ...parts: Buffer[]): Buffer {
  return Buffer.concat([
    text("GIF89a"),
    little(width, 2),
    little(height, 2),
    Buffer.from([0x91, 0, 0]),
    Buffer.alloc(12, 0x3b),
    ...parts,
    Buffer.from([0x3b]),
  ])
}

// WebP

function webpChunk(type: string, data: Buffer): Buffer {
  return Buffer.concat([
    text(type),
    little(data.length, 4),
    data,
    Buffer.alloc(data.length % 2),
  ])
}

function webp(...chunks: Buffer[]): Buffer {
  const body = Buffer.concat([text("WEBP"), ...chunks])
  return Buffer.concat([text("RIFF"), little(body.length, 4), body])
}

function lossy(width: number, height: number): Buffer {
  const header = 0x10 | (4 << 5)
  return webpChunk(
    "VP8 ",
    Buffer.concat([
      little(header, 3),
      Buffer.from([0x9d, 0x01, 0x2a]),
      little(width, 2),
      little(height, 2),
      Buffer.alloc(5, 7),
    ])
  )
}

function lossless(width: number, height: number): Buffer {
  return webpChunk(
    "VP8L",
    Buffer.concat([
      Buffer.from([0x2f]),
      little(width - 1 + (height - 1) * 2 ** 14, 4),
      Buffer.alloc(6, 7),
    ])
  )
}

function extended(width: number, height: number, flags: number): Buffer {
  return webpChunk(
    "VP8X",
    Buffer.concat([
      little(flags, 4),
      little(width - 1, 3),
      little(height - 1, 3),
    ])
  )
}

function animationFrame(x: number, width: number, height: number): Buffer {
  return webpChunk(
    "ANMF",
    Buffer.concat([
      little(x / 2, 3),
      little(0, 3),
      little(width - 1, 3),
      little(height - 1, 3),
      little(100, 4),
      lossless(width, height),
    ])
  )
}

const FILES: [string, Buffer, string, number, number][] = [
  ["PNG", png(300, 200), "image/png", 300, 200],
  ["JPG", jpeg(JFIF, frame(300, 200), SCAN), "image/jpeg", 300, 200],
  [
    "progressive JPG",
    jpeg(JFIF, frame(300, 200, 0xc2), SCAN, SCAN),
    "image/jpeg",
    300,
    200,
  ],
  [
    "rotated JPG",
    jpeg(exif(6), frame(300, 200), SCAN),
    "image/jpeg",
    200,
    300,
  ],
  ["GIF", gif(30, 20, gifFrame(30, 20)), "image/gif", 30, 20],
  [
    "animated GIF",
    gif(
      30,
      20,
      GIF_LOOP,
      GIF_DELAY,
      gifFrame(30, 20),
      GIF_DELAY,
      gifFrame(5, 4, true)
    ),
    "image/gif",
    30,
    20,
  ],
  ["lossy WebP", webp(lossy(300, 200)), "image/webp", 300, 200],
  ["lossless WebP", webp(lossless(300, 200)), "image/webp", 300, 200],
  [
    "WebP with a color profile and transparency",
    webp(
      extended(300, 200, 0x30),
      webpChunk("ICCP", Buffer.alloc(3)),
      webpChunk("ALPH", Buffer.alloc(5)),
      lossy(300, 200)
    ),
    "image/webp",
    300,
    200,
  ],
  [
    "animated WebP",
    webp(
      extended(300, 200, 0x02),
      webpChunk("ANIM", Buffer.alloc(6)),
      animationFrame(0, 300, 200),
      animationFrame(10, 20, 30)
    ),
    "image/webp",
    300,
    200,
  ],
]

describe("readImageFile", () => {
  it.each(FILES)("reads a %s", (_, file, type, width, height) => {
    expect(readImageFile(file)).toEqual({ image: { type, width, height } })
  })

  // Written by real encoders, one pixel each.
  it.each([
    ["lossy", "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"],
    ["lossless", "UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=="],
    [
      "transparent",
      "UklGRkoAAABXRUJQVlA4WAoAAAAQAAAAAAAAAAAAQUxQSAwAAAARBxAR/Q9ERP8DAABWUDggGAAAABQBAJ0BKgEAAQAAAP4AAA3AAP7mtQAAAA==",
    ],
    [
      "animated",
      "UklGRlIAAABXRUJQVlA4WAoAAAASAAAAAAAAAAAAQU5JTQYAAAD/////AABBTk1GJgAAAAAAAAAAAAAAAAAAAGQAAABWUDhMDQAAAC8AAAAQBxAREYiI/gcA",
    ],
  ])("reads a real %s WebP", (_, base64) => {
    expect(readImageFile(Buffer.from(base64, "base64"))).toEqual({
      image: { type: "image/webp", width: 1, height: 1 },
    })
  })

  it.each([
    [1, 300, 200],
    [2, 300, 200],
    [3, 300, 200],
    [4, 300, 200],
    [5, 200, 300],
    [6, 200, 300],
    [7, 200, 300],
    [8, 200, 300],
    [9, 300, 200],
  ])("reads a JPG with orientation %d", (orientation, width, height) => {
    for (const isLittle of [true, false]) {
      const file = jpeg(exif(orientation, isLittle), frame(300, 200), SCAN)
      expect(readImageFile(file)).toEqual({
        image: { type: "image/jpeg", width, height },
      })
    }
  })

  it("uses only the first Exif part of a JPG, and ignores a damaged one", () => {
    const size = { type: "image/jpeg", width: 300, height: 200 }
    const damaged = segment(
      0xe1,
      Buffer.concat([text("Exif\0\0MM\0*"), big(0xfffffff0, 4)])
    )
    const empty = segment(0xe1, text("Exif\0"))

    for (const first of [exif(1), damaged, empty]) {
      const file = jpeg(first, exif(6), frame(300, 200), SCAN)
      expect(readImageFile(file)).toEqual({ image: size })
    }
  })

  it("does not take the size of a preview inside a JPG", () => {
    const preview = segment(0xe2, jpeg(frame(16, 12), SCAN))

    expect(readImageFile(jpeg(preview, frame(300, 200), SCAN))).toEqual({
      image: { type: "image/jpeg", width: 300, height: 200 },
    })
  })

  it.each([
    [0, 0, 30, 20],
    [50, 3, 50, 20],
    [3, 50, 30, 50],
  ])(
    "makes a GIF of %d by %d large enough for its first frame",
    (screenWidth, screenHeight, width, height) => {
      const file = gif(
        screenWidth,
        screenHeight,
        gifFrame(30, 20),
        gifFrame(90, 90)
      )
      expect(readImageFile(file)).toEqual({
        image: { type: "image/gif", width, height },
      })
    }
  )

  it("accepts what cameras write after the end of a JPG", () => {
    const file = Buffer.concat([
      jpeg(frame(300, 200), SCAN),
      jpeg(frame(16, 12), SCAN),
    ])

    expect(readImageFile(file)).toMatchObject({ image: { width: 300 } })
  })

  it("reads a WebP with a million empty chunks in a moment", () => {
    const empty = Buffer.alloc(8 * 1_000_000)
    const start = performance.now()

    expect(readImageFile(webp(lossy(300, 200), empty))).toEqual({
      image: { type: "image/webp", width: 300, height: 200 },
    })
    expect(performance.now() - start).toBeLessThan(5000)
  })

  it("reads only the bytes that it is given", () => {
    const pool = Buffer.concat([text("<svg"), png(300, 200), text("rest")])
    const file = new Uint8Array(pool).subarray(4, pool.length - 4)

    expect(readImageFile(file)).toMatchObject({ image: { width: 300 } })
  })

  it.each([
    ["an empty file", Buffer.alloc(0)],
    ["a text", text("photo.png")],
    ["a page", text("<!doctype html><html><body>Hi</body></html>")],
    ["a page with an SVG", text("<html><svg></svg></html>")],
    ["another XML file", text('<?xml version="1.0"?><rss></rss>')],
    ["a PDF", text("%PDF-1.7\n")],
    ["an MP4 film", text("\0\0\0\x18ftypmp42\0\0\0\0mp42isom")],
    ["a WebM film", text("\x1a\x45\xdf\xa3\x9f\x42\x86\x81\x01")],
    ["an AVI film", text("RIFF\x04\0\0\0AVI ")],
    ["an AVIF image", text("\0\0\0\x1cftypavif\0\0\0\0avifmif1miaf")],
    ["a TIFF image", text("II*\0\x08\0\0\0")],
    ["a BMP image", text("BM\x1e\0\0\0\0\0\0\0")],
  ])("refuses %s, whatever its name says", (_, file) => {
    expect(readImageFile(file)).toEqual(UNSUPPORTED)
  })

  it.each([
    ["a PNG without a width", png(0, 200)],
    ["a PNG that is too wide", png(2 ** 31, 200)],
    ["a PNG without pixels", png(3, 2, pngChunk("IEND", Buffer.alloc(0)))],
    [
      "a PNG with two headers",
      png(3, 2, png(3, 2).subarray(8)),
    ],
    [
      "a PNG with a chunk that claims too much",
      png(3, 2, big(0xffffffff, 4), text("IDAT"), Buffer.alloc(20)),
    ],
    [
      "a PNG with a chunk that claims too little",
      png(3, 2, big(2, 4), text("IDAT"), Buffer.alloc(40)),
    ],
    ["a JPG without a height", jpeg(frame(300, 0), SCAN)],
    ["a JPG without pixels", jpeg(frame(300, 200))],
    ["a JPG without a frame", jpeg(SCAN)],
    ["a JPG with two frames", jpeg(frame(3, 2), frame(30, 20), SCAN)],
    ["a lossless JPG", jpeg(frame(300, 200, 0xc3), SCAN)],
    [
      "a JPG with a part that claims no length",
      jpeg(Buffer.from([0xff, 0xe0, 0, 0]), frame(3, 2), SCAN),
    ],
    [
      "a JPG with a part that claims too much",
      jpeg(Buffer.from([0xff, 0xe0, 0xff, 0xff]), frame(3, 2), SCAN),
    ],
    ["a GIF without a frame", gif(30, 20, GIF_LOOP)],
    ["a GIF without a size", gif(0, 0, gifFrame(0, 0))],
    ["a GIF with an unknown part", gif(30, 20, Buffer.from([0x99]))],
    ["a WebP without chunks", webp()],
    ["a WebP without pixels", webp(extended(300, 200, 0))],
    ["a WebP without a width", webp(lossy(0, 200))],
    [
      "a WebP with pixels of another size",
      webp(extended(300, 200, 0), lossy(30, 20)),
    ],
    [
      "a WebP with a frame outside of it",
      webp(extended(300, 200, 0x02), animationFrame(10, 300, 200)),
    ],
    ["an animated WebP without frames", webp(extended(300, 200, 0x02))],
  ])("refuses %s", (_, file) => {
    expect(readImageFile(file)).toEqual(UNSUPPORTED)
  })

  it.each(FILES)("refuses a %s that is cut off at any byte", (_, file) => {
    for (let length = 0; length < file.length; length++) {
      expect(readImageFile(file.subarray(0, length))).toEqual(UNSUPPORTED)
    }
  })

  it.each(FILES)("never throws or hangs on a damaged %s", (_, file) => {
    for (let at = 0; at < file.length; at++) {
      for (const value of [0, 1, 0x7f, 0x80, 0xff]) {
        const damaged = Buffer.from(file)
        damaged[at] = value
        expect(() => readImageFile(damaged)).not.toThrow()
      }
    }
  })
})
