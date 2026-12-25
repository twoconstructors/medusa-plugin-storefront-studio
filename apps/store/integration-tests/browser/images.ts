/** What the tests of images in the editor share. */
import type { APIRequestContext, Page } from "@playwright/test"
import { answerOf, editor } from "./editor"
import { signIn } from "./test"

export const IMAGES = "/admin/content/images"

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
)

export const fileOf = (name: string, buffer: Buffer = PNG) => ({
  name,
  mimeType: "image/png",
  buffer,
})

/** Adds an image without the browser, and gives back its id. */
export async function storeImage(
  request: APIRequestContext,
  name: string,
  texts: { alt: string; translations?: Record<string, string> } = { alt: "" }
): Promise<string> {
  const headers = await signIn(request)
  const { image } = await answerOf(
    request.post(IMAGES, { headers, multipart: { file: fileOf(name) } })
  )
  await answerOf(
    request.post(`${IMAGES}/${image.id}`, { headers, data: texts })
  )
  return image.id
}

/** The library over the editor. */
export const picker = (page: Page) =>
  page.getByRole("dialog", { name: "Choose an image" })
export const pickerButton = (page: Page, name: string) =>
  picker(page).getByRole("button", { name, exact: true })
export const tile = (page: Page, name: string) =>
  picker(page)
    .getByRole("list", { name: "Images" })
    .getByRole("button", { name })
export const altField = (page: Page, name = "Alt text") =>
  picker(page).getByLabel(name, { exact: true })
/** Uploads files in the picker, as its button does. */
export const upload = (page: Page, ...files: ReturnType<typeof fileOf>[]) =>
  picker(page).locator("input[type=file]").setInputFiles(files)

/** The image that a field shows, by the field's label. */
export const imageCard = (page: Page, label: string) =>
  editor(page)
    .locator(".sfs-field")
    .filter({ hasText: new RegExp(`^${label}`) })
    .locator(".sfs-image-card")
/** The image in the preview's Hero. */
export const previewImage = (page: Page) =>
  editor(page).frameLocator("iframe").locator(".hero img")
