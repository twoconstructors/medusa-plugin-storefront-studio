import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"
import ts from "typescript"
import en from "../json/en.json"

/**
 * Nothing else says that a text is missing: the screen then shows its key. Most keys
 * stand in the code as they are, and the others are built from the key above them and
 * what follows, which is read here from the code.
 */
const ROOT = join(__dirname, "../..")
const START = "storefrontStudio."

/** The groups of texts that `recordTexts` gives, one for each kind of record. */
const RECORD_TEXTS = ["products", "collections", "categories"].map(
  (group) => START + group
)

/** What the code for all kinds of records names, and a kind never asks for. */
const NEVER_ASKED = new Set([
  // Medusa has no description of a collection that a visitor could see instead.
  "storefrontStudio.collections.thenPlain",
  "storefrontStudio.collections.section.none",
  // Visitors see every collection, in all channels.
  "storefrontStudio.collections.editor.liveLater",
  "storefrontStudio.collections.editor.notSeen",
  "storefrontStudio.collections.editor.noChannels",
  // Only of a category it can be unknown whether visitors see it.
  "storefrontStudio.products.editor.onceSeen",
  "storefrontStudio.collections.editor.onceSeen",
  // A category has no channels of its own.
  "storefrontStudio.categories.editor.noChannels",
])

/** A store gives the labels of its own definitions there, and the plugin none. */
const OF_A_STORE = ["storefrontStudio.definitions"]

const keys = new Set<string>()
const collect = (group: object, above: string) => {
  for (const [name, text] of Object.entries(group)) {
    const key = above + name
    keys.add(key)
    // Also without what i18next adds for a number or a context.
    for (let end = key.lastIndexOf("_"); end > above.length; ) {
      keys.add(key.slice(0, end))
      end = key.lastIndexOf("_", end - 1)
    }
    if (typeof text === "object" && text !== null) {
      collect(text as object, `${key}.`)
    }
  }
}
collect(en, "")

const files = readdirSync(ROOT, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes("__tests__"))
  .map((file) => join(ROOT, file))

/** What is read from the code: `at` says where, for whoever has to look. */
type Asked = { key: string; at: string }

/** All texts that an expression can be, as far as they stand in the code. */
function textsIn(node: ts.Expression): string[] {
  if (ts.isStringLiteralLike(node)) {
    return [node.text]
  }
  if (ts.isConditionalExpression(node)) {
    return [...textsIn(node.whenTrue), ...textsIn(node.whenFalse)]
  }
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
    return textsIn(node.expression)
  }
  if (ts.isBinaryExpression(node)) {
    return [...textsIn(node.left), ...textsIn(node.right)]
  }
  return []
}

const nameOf = (node: ts.Node | undefined): string | undefined =>
  node && ts.isIdentifier(node) ? node.text : undefined

/** Each way to fill in a template whose parts all stand in the code, and the rest. */
function keysOf(
  { head, templateSpans }: ts.TemplateExpression,
  partsOf: (part: ts.Expression) => string[]
): string[] {
  return templateSpans.reduce<string[]>(
    (starts, { expression, literal }) =>
      starts.flatMap((start) =>
        partsOf(expression).map((part) => start + part + literal.text)
      ),
    [head.text]
  )
}

/** A function such as `text`, which puts the key above before the rest of it. */
type Helper = {
  name: string
  /** Where it is known. */
  scope: ts.Node
  start: string
  isOfRecord: boolean
}

function scopeOf(node: ts.Node): ts.Node {
  let scope = node.parent
  while (!ts.isBlock(scope) && !ts.isSourceFile(scope)) {
    scope = scope.parent
  }
  return scope
}

const isInside = (node: ts.Node, scope: ts.Node): boolean =>
  scope.pos <= node.pos && node.end <= scope.end

const asked: Asked[] = []
/** Above whatever is filled in, which then is one of the group's. */
const groups: Asked[] = []
/** What follows the key above the texts about a record. */
const ofRecords: Asked[] = []
/** The same of a part that gets the key above its texts as `texts`. */
const ofParts = new Map<string, Asked[]>()
const partTexts: (Asked & { part: string })[] = []

for (const path of files) {
  const source = ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
  const at = (node: ts.Node) =>
    `${relative(ROOT, path)}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`
  const hasRecordTexts = /\btexts = recordTexts\(/.test(source.text)
  const helpers: Helper[] = []
  const calls: { node: ts.CallExpression; name: string }[] = []

  /** What the template is the answer of, when that fills in its last part. */
  const helperOf = (
    node: ts.TemplateExpression
  ): Pick<Helper, "name" | "scope"> | undefined => {
    const last = node.templateSpans[node.templateSpans.length - 1]
    let owner: ts.Node | undefined = node
    while (owner && !ts.isArrowFunction(owner)) {
      owner = owner.parent
    }
    const [first] = owner?.parameters ?? []
    if (
      !owner ||
      !first ||
      last.literal.text !== "" ||
      !ts.isIdentifier(first.name) ||
      first.name.text !== nameOf(last.expression) ||
      !ts.isVariableDeclaration(owner.parent)
    ) {
      return undefined
    }
    const name = nameOf(owner.parent.name) ?? ""
    return { name, scope: scopeOf(owner.parent) }
  }

  const readTemplate = (node: ts.TemplateExpression) => {
    const [{ expression, literal }] = node.templateSpans
    const helper = helperOf(node)
    const isOfRecord =
      node.head.text === "" &&
      ((ts.isCallExpression(expression) &&
        nameOf(expression.expression) === "recordTexts") ||
        (nameOf(expression) === "texts" && hasRecordTexts))
    if (isOfRecord || (node.head.text === "" && nameOf(expression) === "texts")) {
      const rests = keysOf(node, (part) =>
        part === expression ? [""] : textsIn(part)
      )
      if (isOfRecord && helper && node.templateSpans.length === 2) {
        helpers.push({ ...helper, start: literal.text, isOfRecord })
      } else if (isOfRecord) {
        ofRecords.push(...rests.map((key) => ({ key, at: at(node) })))
      } else {
        const own = ofParts.get(path) ?? []
        ofParts.set(path, own)
        own.push(...rests.map((key) => ({ key, at: at(node) })))
      }
      return
    }
    if (!node.head.text.startsWith(START)) {
      return
    }
    const whole = keysOf(node, textsIn)
    if (whole.length > 0) {
      asked.push(...whole.map((key) => ({ key, at: at(node) })))
      return
    }
    const above = node.head.text.slice(0, node.head.text.lastIndexOf("."))
    groups.push({ key: above, at: at(node) })
    if (helper && node.templateSpans.length === 1) {
      helpers.push({ ...helper, start: node.head.text, isOfRecord: false })
    }
  }

  const visit = (node: ts.Node) => {
    if (ts.isStringLiteralLike(node) && node.text.startsWith(START)) {
      asked.push({ key: node.text, at: at(node) })
    } else if (ts.isTemplateExpression(node)) {
      readTemplate(node)
    } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const name = nameOf(node.expression)
      if (name !== undefined) {
        calls.push({ node, name })
      }
    } else if (ts.isJsxAttribute(node) && node.name.getText() === "texts") {
      const { initializer } = node
      if (initializer && ts.isStringLiteral(initializer)) {
        partTexts.push({
          part: node.parent.parent.tagName.getText(),
          key: initializer.text,
          at: at(node),
        })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(source)

  for (const { node, name } of calls) {
    const helper = helpers
      .filter((one) => one.name === name && isInside(node, one.scope))
      // The innermost one, as in the code.
      .sort((one, other) => other.scope.pos - one.scope.pos)[0]
    if (helper) {
      const list = helper.isOfRecord ? ofRecords : asked
      list.push(
        ...textsIn(node.arguments[0]).map((rest) => ({
          key: helper.start + rest,
          at: at(node),
        }))
      )
    }
  }
}

const missing = (list: Asked[]) =>
  list
    .filter(({ key }) => !keys.has(key))
    .map(({ key, at }) => `${key} (${at})`)

it("has each text that the code names", () => {
  expect(asked.length).toBeGreaterThan(900)
  expect(missing(asked)).toEqual([])
})

it("has each group that the rest of a key is put below", () => {
  expect(groups.length).toBeGreaterThan(50)
  expect(
    missing(groups.filter(({ key }) => !OF_A_STORE.includes(key)))
  ).toEqual([])
})

it("has the same texts for each kind of record", () => {
  expect(ofRecords.length).toBeGreaterThan(20)
  const asks = RECORD_TEXTS.flatMap((texts) =>
    ofRecords.map(({ key, at }) => ({ key: texts + key, at }))
  )
  expect(missing(asks.filter(({ key }) => !NEVER_ASKED.has(key)))).toEqual([])
  // One that is there after all, or that no code names any more, has to go.
  const isMissing = (known: string) =>
    !keys.has(known) && asks.some(({ key }) => key === known)
  expect([...NEVER_ASKED].filter((key) => !isMissing(key))).toEqual([])
})

it("has the texts of each part that gets the key above them", () => {
  const asks = partTexts.flatMap(({ part, key, at }) => {
    const file = files.find((path) =>
      new RegExp(`export const ${part}\\b`).test(readFileSync(path, "utf8"))
    )
    return (ofParts.get(file ?? "") ?? []).map((rest) => ({
      key: key + rest.key,
      at,
    }))
  })
  expect(asks.length).toBeGreaterThan(10)
  expect(missing(asks)).toEqual([])
})
