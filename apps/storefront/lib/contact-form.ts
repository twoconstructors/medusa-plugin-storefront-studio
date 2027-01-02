"use server"

import type { FormError } from "medusa-storefront-studio-react"
import { postToStore } from "./medusa"

/** Which form it is, and the language that the visitor sees it in. */
export type FormPlace = {
  entryId: string
  blockId: string
  locale: string | null
}

/**
 * `too_many` when the form takes no more messages for now, and `failed` when it is
 * not known that the message has arrived.
 */
export type SendResult =
  | { status: "sent" }
  | { status: "refused"; errors: FormError[] }
  | { status: "too_many" }
  | { status: "failed" }

/** A visitor waits for it, so not for as long as the server would. */
const TIMEOUT = 15_000

/**
 * Sends a visitor's message to Medusa. It runs on this server, which has the
 * publishable key. Anyone can call it with anything, and Medusa checks all of it.
 * Never throws, and logs nothing of the message.
 */
export async function sendMessage(
  place: FormPlace,
  fields: Record<string, unknown>
): Promise<SendResult> {
  try {
    const { entryId, blockId, locale } = place
    // Another text, such as "..", could lead to another route.
    if (![entryId, blockId].every(isId)) {
      return { status: "failed" }
    }
    const query = locale ? `?${new URLSearchParams({ locale })}` : ""
    const answer = await postToStore(
      `content/forms/${entryId}/${blockId}${query}`,
      fields,
      TIMEOUT
    )
    if (answer.ok) {
      return { status: "sent" }
    }
    const { code, errors } = await answer.json()
    if (code === "invalid_form") {
      return { status: "refused", errors }
    }
    if (code === "too_many_messages") {
      return { status: "too_many" }
    }
    console.error(`Medusa answered ${answer.status} for a contact form`)
  } catch (error) {
    console.error("A message could not be sent", error)
  }
  return { status: "failed" }
}

const isId = (value: unknown): boolean =>
  typeof value === "string" && /^\w+$/.test(value)
