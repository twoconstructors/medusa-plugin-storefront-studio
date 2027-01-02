import { usePermissions } from "@medusajs/dashboard/hooks"
import { useTranslation } from "react-i18next"
import { CONTENT_RESOURCE } from "../../../constants"

export type ContentOperation = "read" | "create" | "update" | "delete"

/** What a button of ours does, by whose permission it needs. */
type Operations = {
  [CONTENT_RESOURCE]: ContentOperation
  /** Images of the library. */
  file: "create" | "update" | "delete"
  /** Messages from visitors. */
  customer: "delete"
}

/** The name of one of Medusa's permissions, as a role has it. */
type Permission = Parameters<ReturnType<typeof usePermissions>["hasPermission"]>[0]

/**
 * What the user's roles allow with content, or with what else is Medusa's own.
 * Everything in a store without roles. The server decides; this only saves a click that
 * it would refuse.
 */
export function useContentPermissions<
  Resource extends keyof Operations = typeof CONTENT_RESOURCE,
>(resource = CONTENT_RESOURCE as Resource) {
  const { t } = useTranslation()
  const { hasPermission, isLoading } = usePermissions()
  const permissionTo = (operation: Operations[Resource]) =>
    `${resource}:${operation}` as Permission
  /** The first of them that the user may not do. None as long as it is not known. */
  const missing = (
    ...operations: Operations[Resource][]
  ): Operations[Resource] | undefined =>
    isLoading
      ? undefined
      : operations.find((operation) => !hasPermission(permissionTo(operation)))
  return {
    isLoading,
    missing,
    /** Why the user may not do all of them, if they may not. */
    reasonNotTo: (...operations: Operations[Resource][]): string | undefined => {
      const operation = missing(...operations)
      if (operation === undefined) {
        return undefined
      }
      const text: string = `storefrontStudio.permissions.${resource}.${operation}`
      return t(text, { permission: permissionTo(operation) })
    },
  }
}
