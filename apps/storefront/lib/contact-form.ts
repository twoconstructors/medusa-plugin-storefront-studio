"use server"

import type { FormError } from "medusa-storefront-studio-react"
import { postToStore } from "./medusa"

/** Which form it is, and the language that the visitor sees it in. */
export type FormPlace = {
  entryId: string
  blockId: string
  locale: string | null
}

/** `failed` when it is not known that the message has arrived. */
export type SendResult =
  | { status: "sent" }
  | { status: "refused"; errors: FormError[] }
  | { status: "failed" }

/** A visitor waits for it, so not for as long as the server would. */
const TIMEOUT = 15_000

/**
 * Sends a visitor's message to Medusa. It runs on this server, which has the
 * publishable key. Anyone can call it with anything, and Medusa checks all of it.
 * Never throws, and logs nothing of the message.
 */
export async function sendMessage(
  { entryId, blockId, locale }: FormPlace,
  fields: Record<string, unknown>
): Promise<SendResult> {
  const path = ["content/forms", entryId, blockId]
    .map((part, index) => (index === 0 ? part : encodeURIComponent(part)))
    .join("/")
  const query = locale ? `?${new URLSearchParams({ locale })}` : ""
  try {
    const answer = await postToStore(`${path}${query}`, fields, TIMEOUT)
    if (answer.ok) {
      return { status: "sent" }
    }
    const { code, errors } = await answer.json()
    if (code === "invalid_form") {
      return { status: "refused", errors }
    }
    console.error(`Medusa answered ${answer.status} for a contact form`)
  } catch (error) {
    console.error("A message could not be sent", error)
  }
  return { status: "failed" }
}
