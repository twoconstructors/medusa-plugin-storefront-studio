/** A row of a file, with the number of the line on which it starts, from 1. */
export type CsvRow = { line: number; cells: string[] }

/** An address of the store, or a whole one. */
export const isAddress = (text: string) => /^(\/|https?:)/i.test(text.trim())

/** What spreadsheets put between two cells, by the language that they are set to. */
const SEPARATORS = [",", ";", "\t"]

/**
 * The rows of a CSV file, without empty ones, or `null` when a quote is never closed: then
 * nobody knows which of its lines are in the cell. A cell in quotes can have separators and
 * new lines in it, and two quotes for one. Medusa has such a reader for its products
 * only, which needs their columns.
 */
export function parseCsv(text: string): CsvRow[] | null {
  const content = text.replace(/^\ufeff/, "")
  const separator = separatorOf(content)
  const rows: CsvRow[] = []
  let line = 1
  let row: CsvRow = { line, cells: [] }
  let cell = ""
  let isQuoted = false

  const endRow = () => {
    row.cells.push(cell)
    cell = ""
    if (row.cells.some((text) => text.trim() !== "")) {
      rows.push(row)
    }
  }
  for (let index = 0; index < content.length; index++) {
    const character = content[index]
    const isLineEnd =
      character === "\n" || (character === "\r" && content[index + 1] !== "\n")
    if (isLineEnd) {
      line++
    }
    if (isQuoted) {
      if (character !== '"') {
        cell += character
      } else if (content[index + 1] === '"') {
        cell += '"'
        index++
      } else {
        isQuoted = false
      }
    } else if (character === '"' && cell.trim() === "") {
      cell = ""
      isQuoted = true
    } else if (character === separator) {
      row.cells.push(cell)
      cell = ""
    } else if (isLineEnd) {
      endRow()
      row = { line, cells: [] }
    } else if (character !== "\r") {
      cell += character
    }
  }
  if (isQuoted) {
    return null
  }
  endRow()
  return rows
}

/**
 * The one that gives the first line with something in it the most addresses, which can
 * have a separator in them, and then the one that it has most often.
 */
function separatorOf(content: string): string {
  const first = content.split(/[\r\n]+/).find((line) => line.trim() !== "") ?? ""
  const countOf = (separator: string) => {
    const cells = first.split(separator)
    const addresses = cells.filter((cell) => isAddress(cell.replace(/^"/, "")))
    return addresses.length * first.length + cells.length
  }
  return SEPARATORS.reduce((best, separator) =>
    countOf(separator) > countOf(best) ? separator : best
  )
}
