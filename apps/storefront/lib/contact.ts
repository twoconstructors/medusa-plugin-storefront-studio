/*
 * An editor's email address and phone number are any text, so only one that is
 * nothing else gets a link. `null` for the rest, which is shown as it is.
 */

/** Encoded, so that the text cannot add a copy or a subject to the message. */
export function mailLink(email: string): string | null {
  const address = email.trim()
  return /^[^\s@]+@[^\s@]+$/.test(address)
    ? `mailto:${address.split("@").map(encodeURIComponent).join("@")}`
    : null
}

/** With digits only, so that the text cannot be a code for the phone itself. */
export function phoneLink(phone: string): string | null {
  const number = phone
    // The zero in "+44 (0)20" is only for calls from inside the country.
    .replace(/(\+.*)\(0\)/, "$1")
    .replace(/[\s().-]/g, "")
  return /^\+?\d+$/.test(number) ? `tel:${number}` : null
}
