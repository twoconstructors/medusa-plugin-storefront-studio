import type { FormMessage } from "../modules/storefront-studio/domain/form-messages"

/** The email about a message that a visitor sent, for the owner of the store. */
export function formMessageEmail({
  name,
  email,
  message,
  entry_title,
  locale,
}: FormMessage): { subject: string; text: string; html: string } {
  const page = locale === null ? entry_title : `${entry_title} (${locale})`
  return {
    // Without what the visitor wrote, which a mailbox shows at once.
    subject: `New message: ${entry_title}`,
    text: `${message}\n\nName: ${name}\nEmail: ${email}\nSent from: ${page}\n`,
    html: [
      `<p style="white-space: pre-wrap">${escapeHtml(message)}</p>`,
      "<p>",
      `Name: ${escapeHtml(name)}<br>`,
      `Email: <a href="mailto:${addressInLink(email)}">${escapeHtml(email)}</a><br>`,
      `Sent from: ${escapeHtml(page)}`,
      "</p>",
    ].join("\n"),
  }
}

/** An address can have a `?` or `&`, which would add a subject or a copy. */
const addressInLink = (email: string): string =>
  encodeURIComponent(email).replace("%40", "@")

const ESCAPED: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => ESCAPED[character] ?? character)
