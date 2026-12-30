import { Button, Drawer, Heading, Text } from "@medusajs/ui"
import { useState } from "react"
import { useTranslation } from "react-i18next"

/** What a developer has to write, by the key of the step that explains it. */
const stepsFor = (adminUrl: string) => [
  {
    name: "option",
    code: `storefronts: [
  {
    name: "My storefront",
    url: "https://shop.example.com",
  },
]`,
  },
  {
    name: "page",
    code: `GET /store/content/preview/:id
x-publishable-api-key: pk_…
x-storefront-studio-preview-token: …`,
  },
  {
    name: "headers",
    code: `Content-Security-Policy: frame-ancestors ${adminUrl}
Referrer-Policy: no-referrer
X-Robots-Tag: noindex
Cache-Control: no-store`,
  },
  {
    name: "connection",
    code: `<PreviewConnection
  adminUrl="${adminUrl}"
  onRefresh={…}
  onToken={…}
/>`,
  },
]

/** Explains the plugin's option and the storefront's preview page. */
export const PreviewSetupDrawer = ({ onClose }: { onClose: () => void }) => {
  const { t } = useTranslation()
  const [opener] = useState(() => document.activeElement)

  return (
    <Drawer open onOpenChange={onClose}>
      <Drawer.Content
        className="sfs-drawer"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          // Without a trigger of its own, the drawer would drop the focus.
          event.preventDefault()
          if (opener instanceof HTMLElement) {
            opener.focus()
          }
        }}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">
              {t("storefrontStudio.editor.preview.setup.title")}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        {/* Nothing in it has the focus, so the keyboard needs it to scroll. */}
        <Drawer.Body
          className="sfs-drawer-body"
          role="region"
          aria-label={t("storefrontStudio.editor.preview.setup.title")}
          tabIndex={0}
        >
          <Text size="small">
            {t("storefrontStudio.editor.preview.setup.text")}
          </Text>
          <ol className="sfs-setup-steps">
            {stepsFor(window.location.origin).map(({ name, code }) => (
              <li key={name}>
                <h3 className="txt-compact-small-plus">
                  {t(`storefrontStudio.editor.preview.setup.${name}.title`)}
                </h3>
                <Text size="small" className="text-ui-fg-subtle">
                  {t(`storefrontStudio.editor.preview.setup.${name}.text`)}
                </Text>
                <pre className="bg-ui-bg-subtle rounded-lg">
                  <code>{code}</code>
                </pre>
              </li>
            ))}
          </ol>
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontStudio.editor.preview.setup.more")}
          </Text>
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant="secondary"
            onClick={onClose}
          >
            {t("storefrontStudio.dialog.close")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
