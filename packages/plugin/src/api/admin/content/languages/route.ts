import type {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { Modules, normalizeLocale } from "@medusajs/framework/utils"
import { storeLanguages } from "../../../utils/store-languages"

/** The languages that the store has now, and that of the original. */
export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
): Promise<void> {
  const { others, original } = await storeLanguages(req.scope)
  // All of them, because their codes need not be normalised.
  const known = await req.scope
    .resolve(Modules.TRANSLATION)
    .listLocales({}, { select: ["code", "name"] })
  const names = new Map(
    known.map(({ code, name }) => [normalizeLocale(code), name])
  )
  // Medusa can have a language without a record of it, and so without a name.
  const withName = (code: string) => ({ code, name: names.get(code) || code })
  res.json({
    languages: others.map(withName),
    original: original === null ? null : withName(original),
  })
}
