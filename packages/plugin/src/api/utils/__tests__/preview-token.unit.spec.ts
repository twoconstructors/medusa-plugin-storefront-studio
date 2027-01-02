import { createHmac, createSecretKey, generateKeyPairSync } from "node:crypto"
import {
  createPreviewToken,
  derivePreviewKey,
  readPreviewToken,
} from "../preview-token"

const key = derivePreviewKey("supersecret")
const draft = { entry_id: "sfentry_1", version: null }

afterEach(() => {
  jest.useRealTimers()
})

describe("a preview token", () => {
  it("opens the draft or the version that it was made for", () => {
    for (const subject of [draft, { entry_id: "sfentry_2", version: 3 }]) {
      const { token } = createPreviewToken(key, subject)
      expect(readPreviewToken(key, token)).toEqual(subject)
    }
  })

  it("is valid for 15 minutes", () => {
    jest.useFakeTimers({ now: new Date("2026-12-25T10:00:00.000Z") })
    const { token, expires_at } = createPreviewToken(key, draft)

    expect(expires_at).toBe("2026-12-25T10:15:00.000Z")
    jest.setSystemTime(new Date("2026-12-25T10:14:59.999Z"))
    expect(readPreviewToken(key, token)).toEqual(draft)
    jest.setSystemTime(new Date(expires_at))
    expect(readPreviewToken(key, token)).toBeUndefined()
  })

  it("is refused when any character of it was changed", () => {
    const { token } = createPreviewToken(key, draft)
    for (let index = 0; index < token.length; index++) {
      const other = token[index] === "A" ? "B" : "A"
      const changed = token.slice(0, index) + other + token.slice(index + 1)
      expect(readPreviewToken(key, changed)).toBeUndefined()
    }
  })

  it("is refused when it has another form", () => {
    const { token } = createPreviewToken(key, draft)
    const [content] = token.split(".")
    for (const wrong of [
      "",
      ".",
      "nonsense",
      content,
      `${content}.`,
      `${token}.`,
      `${token}.${token}`,
      `${token}, ${token}`,
      ` ${token}`,
    ]) {
      expect(readPreviewToken(key, wrong!)).toBeUndefined()
    }
  })

  it("is refused when it is signed with another key, also the secret itself", () => {
    const { token } = createPreviewToken(derivePreviewKey("other"), draft)
    expect(readPreviewToken(key, token)).toBeUndefined()

    const [content] = createPreviewToken(key, draft).token.split(".")
    const signature = createHmac("sha256", "supersecret")
      .update(content!)
      .digest("base64url")
    expect(readPreviewToken(key, `${content}.${signature}`)).toBeUndefined()
  })
})

describe("derivePreviewKey", () => {
  it("takes the secret in every form that Medusa does", () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
    const pem = privateKey.export({ type: "pkcs8", format: "pem" })
    const passphrase = "open"
    const encrypted = privateKey.export({
      type: "pkcs8",
      format: "pem",
      cipher: "aes-256-cbc",
      passphrase,
    })

    expect(derivePreviewKey(Buffer.from("supersecret"))).toEqual(key)
    expect(derivePreviewKey(createSecretKey("supersecret", "utf8"))).toEqual(key)

    const fromKey = derivePreviewKey(privateKey)
    expect(fromKey).not.toEqual(key)
    expect(derivePreviewKey({ key: pem, passphrase: "" })).toEqual(fromKey)
    expect(derivePreviewKey({ key: encrypted, passphrase })).toEqual(fromKey)
  })
})
