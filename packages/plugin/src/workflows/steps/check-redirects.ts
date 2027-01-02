import type { MedusaContainer } from "@medusajs/framework/types"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { entryLink, parseTarget } from "../../definitions"
import { parseLink } from "../../definitions/links"
import {
  InvalidRedirectsError,
  type RedirectError,
} from "../../modules/storefront-studio/domain/errors"
import {
  MAX_ADDRESS_BYTES,
  parseAddress,
  wholeAddress,
  type Address,
  type NewRedirect,
  type RedirectChange,
  type RedirectTarget,
} from "../../modules/storefront-studio/domain/redirects"
import { channelsNotThere, unknownChannel } from "./unknown-channels"
import { targetsNotThere, unknownTarget } from "./unknown-targets"

/**
 * A redirect as someone writes it. It leads either to `url`, or to the target that
 * `reference` and `reference_id` name.
 */
export type RedirectInput = {
  /** The old address, with what is after the `?`, such as `/towel.html?id=12`. */
  path: string
  /** A path, such as `/about`, or an address that starts with `http(s)://`. */
  url?: string | null
  /** `page`, `product`, `collection`, `category` or another type with addresses. */
  reference?: string | null
  reference_id?: string | null
  /** For one channel only. `null`, as when it is left out, for all. */
  sales_channel_id?: string | null
}

/** Checks each redirect by itself, and gives all in the form that is stored. */
export const checkRedirectsStep = createStep(
  "check-redirects",
  async (input: RedirectInput[], { container }) => {
    const errors: RedirectError[] = []
    const checked = input.flatMap((redirect, index): NewRedirect[] => {
      const address = addressOf(redirect.path, index, errors)
      const target = targetOf(redirect, index, errors)
      const sales_channel_id = redirect.sales_channel_id ?? null
      return address && target ? [{ ...address, ...target, sales_channel_id }] : []
    })
    await refuseUnknown(container, input, errors)
    return new StepResponse(checked)
  }
)

/** The same for changes. What was left out of one is left out again. */
export const checkRedirectChangesStep = createStep(
  "check-redirect-changes",
  async (
    input: ({ id: string } & Partial<RedirectInput>)[],
    { container }
  ) => {
    const errors: RedirectError[] = []
    const checked = input.map((redirect, index): RedirectChange => {
      const { id, path, url, reference, reference_id, sales_channel_id } =
        redirect
      const hasTarget = [url, reference, reference_id].some(
        (value) => value !== undefined
      )
      return {
        id,
        ...(path !== undefined && addressOf(path, index, errors)),
        ...(hasTarget && targetOf(redirect, index, errors)),
        ...(sales_channel_id !== undefined && { sales_channel_id }),
      }
    })
    await refuseUnknown(container, input, errors)
    return new StepResponse(checked)
  }
)

export function addressOf(
  path: string,
  index: number,
  errors: RedirectError[]
): Address | undefined {
  const refuse = (code: RedirectError["code"], message: string) => {
    errors.push({ index, path: "path", code, message })
    return undefined
  }
  const address = parseAddress(path)
  if (address === null) {
    return refuse(
      "invalid_address",
      'An old address starts with one "/", such as "/shop/towel.html?id=12", and has no "#".'
    )
  }
  if (address.path === "/") {
    return refuse(
      "homepage_address",
      "The storefront always has its homepage there, so nobody would be sent on."
    )
  }
  return Buffer.byteLength(wholeAddress(address)) > MAX_ADDRESS_BYTES
    ? refuse("address_too_long", "This address is too long.")
    : address
}

export function targetOf(
  { url, reference, reference_id }: Partial<RedirectInput>,
  index: number,
  errors: RedirectError[]
): RedirectTarget | undefined {
  const isTyped = (url ?? "").trim() !== ""
  if (!reference && !reference_id) {
    const link = isTyped ? parseLink(url!) : null
    // Neither is a place that a storefront can send a visitor to.
    if (link !== null && !/^(mailto|tel):/i.test(link)) {
      return { reference: null, reference_id: null, url: link }
    }
    errors.push({
      index,
      path: "url",
      ...(isTyped
        ? {
            code: "invalid_link",
            message: 'This must start with "/", "https://" or "http://".',
          }
        : { code: "required", message: "A redirect has to lead somewhere." }),
    })
    return undefined
  }
  if (isTyped) {
    errors.push({
      index,
      path: "url",
      code: "invalid_link",
      message: "A redirect leads to a target or to a typed address, not to both.",
    })
    return undefined
  }
  const missing = !reference ? "reference" : !reference_id ? "reference_id" : null
  if (missing !== null) {
    errors.push({
      index,
      path: missing,
      code: "required",
      message: "A target has both a reference and a reference_id.",
    })
    return undefined
  }
  const target = parseTarget(entryLink(reference!, reference_id!))
  if (!target) {
    errors.push({
      index,
      path: "reference",
      code: "invalid_link",
      message:
        "A reference is page, product, collection, category or another type of content, and reference_id is its id.",
    })
    return undefined
  }
  return { reference: target.kind, reference_id: target.id, url: null }
}

/** Adds what does not exist to the errors, and fails when there are any. */
async function refuseUnknown(
  container: MedusaContainer,
  input: Partial<RedirectInput>[],
  errors: RedirectError[]
): Promise<void> {
  const refused = new Set(errors.map(({ index }) => index))
  const targets = input.flatMap(({ reference, reference_id }, index) =>
    reference && reference_id && !refused.has(index)
      ? [{ kind: reference, id: reference_id, index }]
      : []
  )
  for (const target of await targetsNotThere(container, targets)) {
    errors.push({
      index: target.index,
      path: "reference_id",
      ...unknownTarget(target),
    })
  }
  const channelIds = input.flatMap(({ sales_channel_id }) =>
    sales_channel_id ? [sales_channel_id] : []
  )
  const gone = new Set(
    await channelsNotThere(container, [...new Set(channelIds)])
  )
  input.forEach(({ sales_channel_id }, index) => {
    if (sales_channel_id && gone.has(sales_channel_id)) {
      errors.push({
        index,
        path: "sales_channel_id",
        ...unknownChannel(sales_channel_id),
      })
    }
  })
  if (errors.length > 0) {
    throw new InvalidRedirectsError(errors.sort((a, b) => a.index - b.index))
  }
}
