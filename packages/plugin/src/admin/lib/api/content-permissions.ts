import { usePermissions } from "@medusajs/dashboard/hooks"
import { useTranslation } from "react-i18next"
import { CONTENT_RESOURCE } from "../../../constants"

export type ContentOperation = "read" | "create" | "update" | "delete"

/** The name of one of Medusa's permissions, as a role has it. */
type Permission = Parameters<ReturnType<typeof usePermissions>["hasPermission"]>[0]

const permissionTo = (operation: ContentOperation): Permission =>
  `${CONTENT_RESOURCE}:${operation}` as Permission

/**
 * What the user's roles allow with content. Everything in a store without roles. The
 * server decides; this only saves a click that it would refuse.
 */
export function useContentPermissions() {
  const { t } = useTranslation()
  const { hasPermission, isLoading } = usePermissions()
  /** The first of them that the user may not do. None as long as it is not known. */
  const missing = (
    ...operations: ContentOperation[]
  ): ContentOperation | undefined =>
    isLoading
      ? undefined
      : operations.find((operation) => !hasPermission(permissionTo(operation)))
  return {
    isLoading,
    missing,
    /** Why the user may not do all of them, if they may not. */
    reasonNotTo: (...operations: ContentOperation[]): string | undefined => {
      const operation = missing(...operations)
      return (
        operation &&
        t(`storefrontStudio.permissions.${operation}`, {
          permission: permissionTo(operation),
        })
      )
    },
  }
}
