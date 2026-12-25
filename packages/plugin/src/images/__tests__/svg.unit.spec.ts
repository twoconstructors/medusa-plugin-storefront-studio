import { readImageFile } from "../image-file"

const NAMESPACES =
  'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"'

/** A drawing of 10 by 10 around `content`. */
const svg = (content: string) =>
  `<svg ${NAMESPACES} width="10" height="10">${content}</svg>`

const read = (file: string) => readImageFile(Buffer.from(file))

const UNSAFE = { problem: { code: "unsafe_svg", message: expect.any(String) } }

const accepted = (width: number | null, height: number | null) => ({
  image: { type: "image/svg+xml", width, height },
})

const FIGMA = `<svg width="48" height="24" viewBox="0 0 48 24" fill="none" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">
<g clip-path="url(#clip0_12_34)" filter="url(#filter0_d_12_34)">
<rect width="48" height="24" rx="4" fill="url(#pattern0)"/>
<path fill-rule="evenodd" clip-rule="evenodd" d="M12 2L2 7L12 12Z" fill="url(#paint0_linear_12_34)" style="mix-blend-mode:multiply"/>
<mask id="mask0" style="mask-type:luminance" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="24"><path d="M0 0h48v24H0z" fill="white"/></mask>
</g>
<defs>
<pattern id="pattern0" patternContentUnits="objectBoundingBox" width="1" height="1"><use xlink:href="#image0" transform="scale(0.01)"/></pattern>
<filter id="filter0_d_12_34" x="0" y="0" width="48" height="24" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feFlood flood-opacity="0" result="BackgroundImageFix"/>
<feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0" result="hardAlpha"/>
<feOffset dy="4"/><feGaussianBlur stdDeviation="2"/>
<feBlend mode="normal" in2="BackgroundImageFix" result="effect1"/>
</filter>
<linearGradient id="paint0_linear_12_34" x1="0" y1="0" x2="48" y2="24" gradientUnits="userSpaceOnUse"><stop stop-color="#fff"/><stop offset="1" stop-opacity="0"/></linearGradient>
<clipPath id="clip0_12_34"><rect width="48" height="24" fill="white"/></clipPath>
<image id="image0" width="100" height="100" xlink:href="data:image/png;base64,iVBORw0KGgo="/>
</defs>
</svg>
`

const ILLUSTRATOR = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Adobe Illustrator 28.0.0, SVG Export Plug-In . SVG Version: 6.00 Build 0)  -->
<svg id="Layer_1" data-name="Layer 1 (copy)" xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 100 50" x="0px" y="0px" style="enable-background:new 0 0 100 50;" xml:space="preserve">
  <defs>
    <style type="text/css"><![CDATA[
      .st0{fill:url(#SVGID_1_);}
      .cls-1, .cls-2 > path { fill: rgb(35, 31, 32); font-family: 'MyriadPro-Regular'; }
      @media (prefers-color-scheme: dark) { .cls-1 { fill: #fff } }
    ]]></style>
  </defs>
  <switch><g><path class="st0" d="M0,0h100v50H0z"/></g></switch>
  <text transform="matrix(1 0 0 1 10 20)"><tspan x="0" y="0" class="cls-1">Hello &amp; &#169;</tspan></text>
</svg>`

const INKSCAPE = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!-- Created with Inkscape (http://www.inkscape.org/) -->

<svg
   width="210mm"
   height="297mm"
   viewBox="0 0 210 297"
   version="1.1"
   id="svg5"
   inkscape:version="1.3 (0e150ed6c4, 2023-07-21)"
   sodipodi:docname="logo (1).svg"
   inkscape:export-filename="C:\\Users\\me\\logo.png"
   xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape"
   xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd"
   xmlns="http://www.w3.org/2000/svg"
   xmlns:svg="http://www.w3.org/2000/svg"
   xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
   xmlns:cc="http://creativecommons.org/ns#"
   xmlns:dc="http://purl.org/dc/elements/1.1/">
  <sodipodi:namedview id="namedview7" pagecolor="#ffffff" showgrid="false" inkscape:zoom="0.7">
    <inkscape:grid type="xygrid" id="grid9" empspacing="5"/>
  </sodipodi:namedview>
  <metadata id="metadata5"><rdf:RDF><cc:Work rdf:about="">
    <dc:format>image/svg+xml</dc:format>
    <dc:type rdf:resource="http://purl.org/dc/dcmitype/StillImage"/>
  </cc:Work></rdf:RDF></metadata>
  <g inkscape:label="Layer 1" inkscape:groupmode="layer" id="layer1">
    <svg:rect style="fill:#ff0000;stroke-width:0.26;-inkscape-stroke:none" id="rect1" width="50" height="60" x="1" y="2"/>
  </g>
</svg>`

describe("readImageFile, with an SVG", () => {
  it.each([
    ["Figma", FIGMA, 48, 24],
    ["Illustrator", ILLUSTRATOR, null, null],
    ["Inkscape", INKSCAPE, 794, 1123],
  ])("accepts a file from %s", (_, file, width, height) => {
    expect(read(file)).toEqual(accepted(width, height))
  })

  it.each([
    ["no part", ""],
    ["a mark for UTF-8", null],
    ["an address inside the file", '<use href="#a"/><use xlink:href="#a"/>'],
    ["quoted addresses", `<path style="fill:url( '#a' )" mask='url("#a")'/>`],
    [
      "rules without a space",
      "<style>@media(prefers-color-scheme:dark){a{fill:red}}@supports(fill:url(#a)){a{fill:red}}</style>",
    ],
    [
      "a photo in the file",
      '<image href="data:image/jpeg;base64,/9j/4AAQ"/>',
    ],
    ["harmless text", "<text>javascript: &lt;script&gt; https://a.b</text>"],
    ["a comment", "<!-- <script>alert(1)</script> -->"],
  ])("accepts %s", (_, content) => {
    const file = content === null ? `\ufeff${svg("")}` : svg(content)
    expect(read(file)).toEqual(accepted(10, 10))
  })

  it.each([
    ["a script", "<script>alert(1)</script>"],
    ["a script from elsewhere", '<script href="https://a.b/c.js"/>'],
    ["an event attribute", '<path onclick="alert(1)"/>'],
    ["an event attribute in capitals", '<path onClick="alert(1)"/>'],
    ["foreignObject", "<foreignObject><p>Hi</p></foreignObject>"],
    ["an animation", '<set attributeName="href" to="javascript:alert(1)"/>'],
    ["a link", '<a href="https://a.b"><path/></a>'],
    ["an image from elsewhere", '<image href="https://a.b/c.png"/>'],
    ["an image in a filter", '<filter><feImage href="#a"/></filter>'],
    [
      "an SVG inside an image",
      '<image href="data:image/svg+xml;base64,PHN2Zz4="/>',
    ],
    ["an unknown element", "<blink/>"],
    ["an element in capitals", "<PATH/>"],
    ["an unknown attribute", '<path src="a"/>'],
    ["another base for addresses", '<g xml:base="https://a.b/"/>'],
  ])("refuses %s", (_, content) => {
    expect(read(svg(content))).toEqual(UNSAFE)
  })

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "java&#10;script:alert(1)",
    "&#106;avascript:alert(1)",
    "&#x6A;&#x61;vascript&#58;alert(1)",
    "&#1;javascript:alert(1)",
    "data:text/html,&lt;script>alert(1)&lt;/script>",
    "data:image/png;base64,AAAA",
    "https://a.b/c.svg#d",
    "//a.b/c.svg#d",
    "/c.svg#d",
    "c.svg#d",
    " #a b",
    "",
  ])("refuses the address %j", (address) => {
    for (const name of ["href", "xlink:href"]) {
      expect(read(svg(`<use ${name}="${address}"/>`))).toEqual(UNSAFE)
      expect(read(svg(`<a ${name}="${address}"/>`))).toEqual(UNSAFE)
    }
  })

  it.each([
    "fill:url(https://a.b/c.svg#d)",
    "fill:url('https://a.b/c.svg#d')",
    "fill:url(c.svg#d)",
    "fill:URL( //a.b )",
    "fill:u\\72l(https://a.b)",
    "fill:url(data:image/png;base64,AAAA)",
    "fill:url(#a) url(https://a.b)",
    "fill:url('#a'",
    "background:image-set('https://a.b' 1x)",
    "background:src('https://a.b')",
    "width:expression(alert(1))",
    "/* url(https://a.b) */",
  ])("refuses the style %j", (css) => {
    expect(read(svg(`<path style="${css}"/>`))).toEqual(UNSAFE)
    expect(read(svg(`<style>path{${css}}</style>`))).toEqual(UNSAFE)
    expect(read(svg(`<style><![CDATA[path{${css}}]]></style>`))).toEqual(UNSAFE)
  })

  it.each([
    ["an import", "<style>@import 'https://a.b/c.css';</style>"],
    ["a font", "<style>@font-face{src:url(https://a.b)}</style>"],
    ["an import that looks like a function", "<style>@import(a)</style>"],
    [
      "a rule without a space that has an address",
      "<style>@supports(fill:url(https://a.b)){}</style>",
    ],
    [
      "a url after an @",
      "<style>@url(https://a.b){}</style>",
    ],
    [
      "an address that a comment splits",
      "<style>path{fill:u<!-- -->rl(https://a.b)}</style>",
    ],
    [
      "an address that CDATA splits",
      "<style>path{fill:ur<![CDATA[l(https://a.b)]]>}</style>",
    ],
    [
      "an address that is written with entities",
      `<style>path{fill:&#117;rl(https://a.b)}</style>`,
    ],
    [
      "an address in an attribute that is written with entities",
      `<path style="fill:&#x75;rl&#40;https://a.b)"/>`,
    ],
    ["an element in a style", "<style><g/></style>"],
    ["an address in another attribute", '<g filter="url(https://a.b#c)"/>'],
    ["an address in a cursor", `<g cursor="url('https://a.b'), auto"/>`],
  ])("refuses %s", (_, content) => {
    expect(read(svg(content))).toEqual(UNSAFE)
  })

  it.each([
    [
      "a script under another prefix",
      '<x:script xmlns:x="http://www.w3.org/2000/svg">alert(1)</x:script>',
    ],
    [
      "a script of a web page",
      '<h:script xmlns:h="http://www.w3.org/1999/xhtml">alert(1)</h:script>',
    ],
    [
      "a harmless name in a web page's namespace",
      '<style xmlns="http://www.w3.org/1999/xhtml">a{}</style>',
    ],
    ["an unknown namespace", '<x:g xmlns:x="https://a.b"/>'],
    ["an attribute of an unknown one", '<g xmlns:x="https://a.b" x:y=""/>'],
    ["a prefix without a namespace", "<x:g/>"],
    [
      "a script among a program's notes",
      `<x:a xmlns:x="http://www.serif.com/"><script/></x:a>`,
    ],
    [
      "an event attribute on a program's note",
      `<x:a xmlns:x="http://www.serif.com/" onload="alert(1)"/>`,
    ],
  ])("refuses %s", (_, content) => {
    expect(read(svg(content))).toEqual(UNSAFE)
  })

  it.each([
    [
      "a document type",
      `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">${svg("")}`,
    ],
    [
      "an entity",
      `<!DOCTYPE svg [ <!ENTITY a "<script>alert(1)</script>"> ]>${svg("&a;")}`,
    ],
    ["an unknown entity", svg("<text>&nbsp;</text>")],
    ["the name of an object's part as an entity", svg("&constructor;")],
    [
      "a stylesheet from elsewhere",
      `<?xml-stylesheet href="https://a.b/c.css"?>${svg("")}`,
    ],
    ["a processing instruction inside", svg("<?php echo 1 ?>")],
    ["another encoding", `<?xml version="1.0" encoding="UTF-7"?>${svg("")}`],
    ["XML 1.1", `<?xml version="1.1"?>${svg("")}`],
    ["no namespace", '<svg width="10" height="10"/>'],
    ["the wrong namespace", '<svg xmlns="http://www.w3.org/1999/xhtml"/>'],
    ["an element that is not closed", svg("<g>")],
    ["an attribute that is there twice", svg('<g id="a" id="b"/>')],
    ["an attribute without quotes", svg("<g id=a/>")],
    ["two first elements", svg("") + svg("")],
    ["text after the end", `${svg("")}alert(1)`],
    ["very deep nesting", svg("<g>".repeat(50_000) + "</g>".repeat(50_000))],
  ])("refuses a file with %s", (_, file) => {
    expect(read(file)).toEqual(UNSAFE)
  })

  it("limits the attributes of one element, not those of the file", () => {
    const attributes = (count: number) =>
      Array.from({ length: count }, (_, index) => ` data-${index}=""`).join("")

    expect(read(svg(`<g${attributes(1000)}/>`.repeat(3)))).toEqual(
      accepted(10, 10)
    )
    // The end is missing, so it was refused before it was read.
    expect(read(svg(`<g${attributes(1001)}`))).toEqual({
      problem: {
        code: "unsafe_svg",
        message: "An element of the SVG has too many attributes.",
      },
    })
  })

  it("refuses an SVG that is not in UTF-8", () => {
    const utf16 = Buffer.from(`\ufeff${svg("")}`, "utf16le")
    const latin1 = Buffer.from(svg("<title>\u00e9</title>"), "latin1")

    expect(readImageFile(utf16)).toEqual(UNSAFE)
    expect(readImageFile(Buffer.from(utf16).swap16())).toEqual(UNSAFE)
    expect(readImageFile(latin1)).toEqual(UNSAFE)
  })

  it("refuses an SVG that is cut off at any byte", () => {
    for (const file of [FIGMA.trim(), ILLUSTRATOR, INKSCAPE]) {
      const bytes = Buffer.from(file)
      for (let length = 0; length < bytes.length; length++) {
        expect(readImageFile(bytes.subarray(0, length))).toHaveProperty(
          "problem"
        )
      }
    }
  })

  it("names the part that it refuses, and shortens a long name", () => {
    expect(read(svg("<script/>"))).toEqual({
      problem: {
        code: "unsafe_svg",
        message: "An SVG must not contain <script>.",
      },
    })
    const { problem } = read(svg(`<${"a".repeat(5000)}/>`)) as {
      problem: { message: string }
    }
    expect(problem.message.length).toBeLessThan(100)
  })

  it.each([
    ["a size", 'width="30" height="20"', 30, 20],
    ["units", 'width="1in" height="2.54cm"', 96, 96],
    ["fractions", 'width="0.2px" height="20.6"', 1, 21],
    ["a size and a viewBox", 'width="30" height="20" viewBox="0 0 9 9"', 30, 20],
    ["a width and a viewBox", 'width="30" viewBox="0 0 200 100"', 30, 15],
    ["a height and a viewBox", 'height="30" viewBox="0,0,200,100"', 60, 30],
    [
      "another size in its style, which Chromium ignores",
      'width="30" height="20" style="width:5px;height:5px"',
      30,
      20,
    ],
    [
      "a size only in its style",
      'style="width:5px;height:5px"',
      null,
      null,
    ],
    ["only a viewBox",'viewBox="0 0 200 100"', null, null],
    ["only a width", 'width="30"', null, null],
    ["nothing", "", null, null],
    [
      "a size of the page around it",
      'width="100%" height="100%" viewBox="0 0 200 100"',
      null,
      null,
    ],
    ["a size of its font", 'width="2em" height="2em"', null, null],
    ["a size of nothing", 'width="0" height="20"', null, null],
    ["a negative size", 'width="-5" height="20"', null, null],
    ["an endless size", 'width="1e999" height="20"', null, null],
    ["a damaged viewBox", 'width="30" viewBox="0 0 a"', null, null],
  ])("reads the size of an SVG with %s", (_, attributes, width, height) => {
    expect(read(`<svg ${NAMESPACES} ${attributes}/>`)).toEqual(
      accepted(width, height)
    )
  })

  // Each takes milliseconds, and would take minutes if the time grew with the
  // square of the length.
  it.each([
    ["spaces", " ".repeat(1_000_000)],
    ["comments", "<!---->".repeat(200_000) + svg("")],
    ["document types", "<!a>".repeat(200_000)],
    ["one long word", svg(`<style>${"a".repeat(1_000_000)}</style>`)],
    ["brackets", svg(`<style>${"url(#a)".repeat(200_000)}</style>`)],
    ["one address", svg(`<use href="#${"a".repeat(1_000_000)}"/>`)],
    ["one number", `<svg ${NAMESPACES} width="${"1".repeat(1_000_000)}x"/>`],
  ])("reads a file full of %s in a moment", (_, file) => {
    const start = performance.now()
    read(file)
    expect(performance.now() - start).toBeLessThan(5000)
  })
})
