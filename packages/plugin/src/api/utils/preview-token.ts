import {
  createHmac,
  createPrivateKey,
  hkdfSync,
  KeyObject,
  timingSafeEqual,
} from "node:crypto"
import type { MedusaRequest } from "@medusajs/framework/http"
import type { ConfigModule } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { PLUGIN_NAME } from "../../constants"
import { isRecord } from "../../definitions/is-record"

/** What a preview token opens. */
export type PreviewSubject = {
  entry_id: string
  /** The number of a published version, or `null` for the draft. */
  version: number | null
}

export type PreviewToken = { token: string; expires_at: string }

type JwtSecret = NonNullable<ConfigModule["projectConfig"]["http"]["jwtSecret"]>

const LIFETIME = 15 * 60 * 1000

/**
 * The key for preview tokens only. Derived from the secret that Medusa signs
 * logins with, so that neither is ever valid as the other.
 */
export function previewKeyOf(scope: MedusaRequest["scope"]): Buffer {
  const { jwtSecret } = scope.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
    .projectConfig.http
  // Medusa does not start without one in production, and has its own elsewhere.
  if (!jwtSecret) {
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Medusa's `jwtSecret` is not set."
    )
  }
  return derivePreviewKey(jwtSecret)
}

export function derivePreviewKey(secret: JwtSecret): Buffer {
  return Buffer.from(
    hkdfSync("sha256", bytesOf(secret), "", `${PLUGIN_NAME}/preview-token`, 32)
  )
}

/** Medusa also takes a private key, in any form that Node can read. */
function bytesOf(secret: JwtSecret): string | Buffer {
  if (typeof secret === "string" || Buffer.isBuffer(secret)) {
    return secret
  }
  const key = secret instanceof KeyObject ? secret : createPrivateKey(secret)
  return key.type === "secret"
    ? key.export()
    : key.export({ type: "pkcs8", format: "der" })
}

/** The token is its own proof: nothing of it is stored. */
export function createPreviewToken(
  key: Buffer,
  { entry_id, version }: PreviewSubject
): PreviewToken {
  const expiresAt = Date.now() + LIFETIME
  const content = Buffer.from(
    JSON.stringify({ entry_id, version, expires_at: expiresAt })
  ).toString("base64url")
  return {
    token: `${content}.${sign(key, content)}`,
    expires_at: new Date(expiresAt).toISOString(),
  }
}

/** What the token opens, or `undefined` for one that is not valid now. */
export function readPreviewToken(
  key: Buffer,
  token: string
): PreviewSubject | undefined {
  const [content, signature, ...rest] = token.split(".")
  if (
    !content ||
    !signature ||
    rest.length > 0 ||
    !isEqual(signature, sign(key, content))
  ) {
    return undefined
  }
  const signed: unknown = JSON.parse(
    Buffer.from(content, "base64url").toString()
  )
  if (!isRecord(signed) || Date.now() >= Number(signed.expires_at)) {
    return undefined
  }
  return {
    entry_id: String(signed.entry_id),
    version: signed.version === null ? null : Number(signed.version),
  }
}

function sign(key: Buffer, content: string): string {
  return createHmac("sha256", key).update(content).digest("base64url")
}

/** Takes as long wherever the two differ. */
function isEqual(given: string, expected: string): boolean {
  const [a, b] = [Buffer.from(given), Buffer.from(expected)]
  return a.length === b.length && timingSafeEqual(a, b)
}
