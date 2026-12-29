/*
 * An editor's email address and phone number are any text, so only one that is
 * nothing else gets a link. `null` for the rest, which is shown as it is.
 */

/**
 * One address: before the `@`, none of the characters that only stand between
 * addresses or around one, and after it, only what a domain can have.
 */
const ADDRESS = /^[^\s@,;:<>()[\]\\"]+@[\p{L}\p{M}\p{N}.-]+$/u

/** Encoded, so that the text cannot add a copy or a subject to the message. */
export function mailLink(email: string): string | null {
  const address = email.trim()
  return ADDRESS.test(address)
    ? `mailto:${address.split("@").map(encodeURIComponent).join("@")}`
    : null
}

/** A number has at most 15 digits. The rest is room for what is between them. */
const LONGEST_PHONE = 40

/** With digits only, so that the text cannot be a code for the phone itself. */
export function phoneLink(phone: string): string | null {
  if (phone.length > LONGEST_PHONE) {
    return null
  }
  const number = phone
    .replace(/\s/g, "")
    // The zero in "+44 (0)20" is only for calls from inside the country. Without
    // the country's code, as in "(0)20", it is a part of the number.
    .replace(/^(\(?(?:\+|00).*)\(0\)/, "$1")
    .replace(/[().-]/g, "")
  return /^\+?\d+$/.test(number) ? `tel:${number}` : null
}
