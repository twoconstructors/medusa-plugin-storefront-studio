import { Tabs } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"

/**
 * The form beside the preview, or on a phone each in a tab. Both are always
 * there, so that neither starts over when the other one is shown.
 */
export const EditorViews = ({
  view,
  onView,
  preview,
  children,
}: {
  /** `edit` or `preview`. It only matters on a phone. */
  view: string
  onView: (view: string) => void
  preview: ReactNode
  children: ReactNode
}) => {
  const { t } = useTranslation()
  return (
    <Tabs value={view} onValueChange={onView} className="sfs-editor-views">
      <div className="sfs-editor-tab-bar sfs-view-bar">
        <Tabs.List aria-label={t("storefrontStudio.editor.views.label")}>
          <Tabs.Trigger value="edit">
            {t("storefrontStudio.editor.views.edit")}
          </Tabs.Trigger>
          <Tabs.Trigger value="preview">
            {t("storefrontStudio.editor.views.preview")}
          </Tabs.Trigger>
        </Tabs.List>
      </div>
      <div className="sfs-editor-main">
        <Tabs.Content
          forceMount
          value="edit"
          // Each has something in it that the Tab key stops at.
          tabIndex={undefined}
          className="sfs-editor-panel"
        >
          {children}
        </Tabs.Content>
        <Tabs.Content
          forceMount
          value="preview"
          tabIndex={undefined}
          className="sfs-preview flex flex-col"
        >
          {preview}
        </Tabs.Content>
      </div>
    </Tabs>
  )
}
