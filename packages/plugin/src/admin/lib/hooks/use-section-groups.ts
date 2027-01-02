import { usePermissions } from "@medusajs/dashboard/hooks"
import { useTranslation } from "react-i18next"
import { READ_CONTENT } from "../../../constants"
import { useDefinitionTexts } from "../texts/definitions"
import { useDefinitions } from "../api/entries"
import { listPath, sectionGroups, type SectionGroup } from "../sections"

/**
 * The plugin's own menu, with a section for each content type that the store adds. It
 * leaves out what the user's role may not open, as Medusa's own menu does.
 */
export function useSectionGroups(): {
  groups: SectionGroup[]
  /** Whether it is not known yet what the role may open. */
  isLoading: boolean
} {
  const { t } = useTranslation()
  const { hasAllPermissions, isLoading } = usePermissions()
  const { data } = useDefinitions()
  const { pluralOf } = useDefinitionTexts("content_types")
  const content: SectionGroup["sections"] = (data?.content_types ?? [])
    .filter(({ plural }) => plural != null)
    .map((type) => ({ label: pluralOf(type), path: listPath(type.type) }))

  const groups: SectionGroup[] = sectionGroups.map(({ label, sections }) => ({
    label: t(label),
    sections: sections.map((section) => ({
      ...section,
      label: t(section.label),
    })),
  }))
  return {
    isLoading,
    groups: [
      ...groups.slice(0, -1),
      { label: t("storefrontStudio.menu.content"), sections: content },
      // The configuration is the last one.
      ...groups.slice(-1),
    ]
      .map(({ label, sections }) => ({
        label,
        sections: sections.filter(
          ({ permissions = [READ_CONTENT] }) =>
            isLoading || hasAllPermissions(permissions as Permissions)
        ),
      }))
      .filter(({ sections }) => sections.length > 0),
  }
}

type Permissions = Parameters<
  ReturnType<typeof usePermissions>["hasAllPermissions"]
>[0]
