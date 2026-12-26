/**
 * What an SVG may contain. A part that is not here refuses the file, so add one
 * only when no browser runs it or loads anything for it. Left out on purpose:
 * `script`, `foreignObject`, `a`, `feImage`, and `animate` and `set`, which can
 * change an address after it was checked.
 */

export const SVG = "http://www.w3.org/2000/svg"
export const XLINK = "http://www.w3.org/1999/xlink"
export const XML = "http://www.w3.org/XML/1998/namespace"
export const XMLNS = "http://www.w3.org/2000/xmlns/"

/**
 * Notes that drawing programs leave for themselves. Their names and values are
 * not compared with a list, so an address in them may lead anywhere. That is
 * safe only as long as browsers do not know these namespaces.
 */
export const NOTES = new Set([
  "http://www.inkscape.org/namespaces/inkscape",
  "http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd",
  "http://www.w3.org/1999/02/22-rdf-syntax-ns#",
  "http://creativecommons.org/ns#",
  "http://web.resource.org/cc/",
  "http://purl.org/dc/elements/1.1/",
  "http://www.bohemiancoding.com/sketch/ns",
  "http://www.serif.com/",
  "https://boxy-svg.com",
  "http://www.vectornator.io",
  "http://vectornator.io",
])

export const ELEMENTS = words(`
  svg g defs symbol use switch title desc metadata style
  path rect circle ellipse line polyline polygon image
  text tspan textPath
  linearGradient radialGradient stop pattern clipPath mask marker
  filter feBlend feColorMatrix feComponentTransfer feComposite
  feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight
  feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge
  feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight
  feTile feTurbulence
`)

/** Names and texts for people, which a browser never reads as CSS. */
export const FREE_ATTRIBUTES = words(`id class lang role name`)
export const FREE_ATTRIBUTE = /^(data|aria)-[\w.-]+$/

/** Attributes without a namespace, besides `href`, which has its own check. */
export const ATTRIBUTES = words(`
  style type media version baseProfile focusable tabindex
  requiredExtensions requiredFeatures systemLanguage
  width height viewBox preserveAspectRatio zoomAndPan enable-background
  x y x1 y1 x2 y2 cx cy r rx ry fx fy fr d points pathLength transform
  transform-origin transform-box
  dx dy rotate textLength lengthAdjust startOffset method spacing side
  gradientUnits gradientTransform spreadMethod offset
  patternUnits patternContentUnits patternTransform
  clipPathUnits maskUnits maskContentUnits
  markerUnits markerWidth markerHeight refX refY orient
  filterUnits primitiveUnits filterRes in in2 result mode values operator
  k1 k2 k3 k4 order kernelMatrix divisor bias targetX targetY edgeMode
  kernelUnitLength preserveAlpha surfaceScale diffuseConstant specularConstant
  specularExponent scale xChannelSelector yChannelSelector azimuth elevation
  stdDeviation tableValues slope intercept amplitude exponent radius z
  pointsAtX pointsAtY pointsAtZ limitingConeAngle
  baseFrequency numOctaves seed stitchTiles
  alignment-baseline baseline-shift clip clip-path clip-rule color
  color-interpolation color-interpolation-filters color-profile color-rendering
  cursor direction display dominant-baseline fill fill-opacity fill-rule filter
  flood-color flood-opacity font font-family font-feature-settings font-kerning
  font-size font-size-adjust font-stretch font-style font-variant
  font-variant-caps font-variant-east-asian font-variant-ligatures
  font-variant-numeric font-variation-settings font-weight
  glyph-orientation-horizontal glyph-orientation-vertical image-rendering
  isolation kerning letter-spacing lighting-color line-height marker marker-end
  marker-mid marker-start mask mask-type mix-blend-mode opacity overflow
  paint-order pointer-events shape-rendering stop-color stop-opacity stroke
  stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin
  stroke-miterlimit stroke-opacity stroke-width text-align text-anchor
  text-decoration text-orientation text-rendering text-transform unicode-bidi
  vector-effect visibility white-space word-spacing writing-mode
`)

/** `xml:base` is left out: it would turn `#a` into an address elsewhere. */
export const XML_ATTRIBUTES = words(`space lang id`)
export const XLINK_ATTRIBUTES = words(`type title show actuate`)

/** `url` has its own check. Every other function that loads is left out. */
export const CSS_FUNCTIONS = words(`
  url rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix icc-color var
  calc min max clamp
  matrix matrix3d translate translatex translatey translatez translate3d scale
  scalex scaley scalez scale3d rotate rotatex rotatey rotatez rotate3d skew
  skewx skewy perspective cubic-bezier steps
  blur brightness contrast drop-shadow grayscale hue-rotate invert opacity
  saturate sepia
  circle ellipse inset polygon path rect
  not is where nth-child nth-last-child nth-of-type nth-last-of-type
`)
export const CSS_RULES = words(`media supports keyframes -webkit-keyframes`)

function words(list: string): Set<string> {
  return new Set(list.trim().split(/\s+/))
}
