import { useTranslation } from "react-i18next"
import { useDefinitionTexts } from "./definitions"
import { useDefinitions } from "./entries"
import { listPath, sectionGroups, type SectionGroup } from "./sections"

/** The plugin's own menu, with a section for each content type that the store adds. */
export function useSectionGroups(): SectionGroup[] {
  const { t } = useTranslation()
  const { data } = useDefinitions()
  const { pluralOf } = useDefinitionTexts("content_types")
  const content = (data?.content_types ?? [])
    .filter(({ plural }) => plural != null)
    .map((type) => ({ label: pluralOf(type), path: listPath(type.type) }))

  const [website, ...others] = sectionGroups.map(({ label, sections }) => ({
    label: t(label),
    sections: sections.map(({ label, path }) => ({ label: t(label), path })),
  }))
  return content.length === 0
    ? [website, ...others]
    : [
        website,
        { label: t("storefrontStudio.menu.content"), sections: content },
        ...others,
      ]
}
