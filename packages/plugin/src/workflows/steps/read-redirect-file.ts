import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { withoutDomain } from "../../definitions/links"
import { isStorableText } from "../../definitions/storable-text"
import { parseCsv } from "../../modules/storefront-studio/domain/csv"
import type { RedirectError } from "../../modules/storefront-studio/domain/errors"
import {
  MAX_IMPORT_LINES,
  type ImportedRedirect,
  type LeftOut,
} from "../../modules/storefront-studio/domain/redirect-import"
import { addressOf, targetOf } from "./check-redirects"

export type RedirectFile = {
  redirects: ImportedRedirect[]
  /** The lines that are wrong by themselves. */
  left_out: LeftOut[]
}

/** The lines of a CSV file, each checked by itself. */
export const readRedirectFileStep = createStep(
  "read-redirect-file",
  async (content: string, { container }) => {
    const parsed = parseCsv(content)
    if (parsed === null) {
      throw refused(
        "redirect_file_open_quote",
        "A cell of this file begins with a quote that is never closed."
      )
    }
    const rows = parsed.map(({ line, cells }) => {
      const [path = "", url = "", channel = ""] = cells.map((cell) => cell.trim())
      return { line, path, url, channel }
    })
    if (rows[0] && !/[/.]/.test(rows[0].path + rows[0].url)) {
      // What the columns are called.
      rows.shift()
    }
    if (rows.length === 0) {
      throw refused("redirect_file_empty", "This file has no redirects.")
    }
    if (rows.length > MAX_IMPORT_LINES) {
      throw refused(
        "redirect_file_too_long",
        `A file can have up to ${MAX_IMPORT_LINES} redirects.`
      )
    }

    const findChannel = await channelsIn(
      container,
      rows.map(({ channel }) => channel)
    )
    const file: RedirectFile = { redirects: [], left_out: [] }
    for (const { line, path, url, channel } of rows) {
      const errors: RedirectError[] = []
      const address = addressOf(withoutDomain(path), 0, errors)
      const target = targetOf({ url }, 0, errors)
      const ids = channel === "" ? [null] : findChannel(channel)
      const code =
        errors[0]?.code ??
        (ids.length === 0
          ? "unknown_channel"
          : ids.length > 1
            ? "ambiguous_channel"
            : undefined)
      if (!address || !target || code !== undefined) {
        file.left_out.push({
          line,
          path: path.slice(0, MAX_SHOWN_PATH),
          // None of these has looked at the other redirects yet.
          code: code as LeftOut["code"],
          with_line: null,
        })
      } else {
        file.redirects.push({
          line,
          ...address,
          ...target,
          sales_channel_id: ids[0] ?? null,
        })
      }
    }
    return new StepResponse(file)
  }
)

/** How much is told of a text that is no address, and can be as long as the file. */
const MAX_SHOWN_PATH = 300

const refused = (code: string, message: string) =>
  new MedusaError(MedusaError.Types.INVALID_DATA, message, code)

/** The ids of the sales channels that have this name or this id. */
async function channelsIn(
  container: MedusaContainer,
  texts: string[]
): Promise<(text: string) => string[]> {
  const asked = [...new Set(texts)].filter(
    (text) => text !== "" && isStorableText(text)
  )
  const channels =
    asked.length === 0
      ? []
      : await container
          .resolve(Modules.SALES_CHANNEL)
          .listSalesChannels(
            { $or: [{ id: asked }, { name: asked }] },
            { select: ["id", "name"], take: null }
          )
  return (text) => {
    const byId = channels.filter(({ id }) => id === text)
    return (byId.length > 0
      ? byId
      : channels.filter(({ name }) => name === text)
    ).map(({ id }) => id)
  }
}
