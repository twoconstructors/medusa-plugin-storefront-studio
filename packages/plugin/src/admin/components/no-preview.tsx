import { EyeSlash } from "@medusajs/icons"
import { Text } from "@medusajs/ui"
import { useTranslation } from "react-i18next"

/** The place beside the form, until there is a preview to show in it (D6). */
export const NoPreview = () => {
  const { t } = useTranslation()
  return (
    <section
      aria-labelledby="sfs-no-preview"
      className="sfs-preview flex flex-col"
    >
      <div className="sfs-editor-tab-bar bg-ui-bg-base border-b" />
      <div className="sfs-no-preview flex flex-1 flex-col items-center justify-center">
        <EyeSlash aria-hidden className="text-ui-fg-muted" />
        <div className="flex flex-col items-center">
          <h2 id="sfs-no-preview" className="txt-compact-medium-plus">
            {t("storefrontStudio.editor.noPreview.title")}
          </h2>
          <Text size="small" leading="compact" className="text-ui-fg-muted">
            {t("storefrontStudio.editor.noPreview.text")}
          </Text>
        </div>
      </div>
    </section>
  )
}
