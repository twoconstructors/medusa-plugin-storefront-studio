import { Button, Drawer, Heading } from "@medusajs/ui"
import { useRef } from "react"
import { useTranslation } from "react-i18next"
import type { ImageUploads, ListedImage } from "../lib/api/images"
import type { Upload } from "../lib/api/upload-queue"
import { FileDrop } from "./file-drop"
import { UploadList } from "./upload-list"

/** Takes files and shows their uploads, which go on when it is closed. */
export const UploadDrawer = ({
  queue,
  uploads,
  onClose,
  onCloseAutoFocus,
}: {
  queue: ImageUploads
  uploads: readonly Upload<ListedImage>[]
  onClose: () => void
  onCloseAutoFocus: (event: Event) => void
}) => {
  const { t } = useTranslation()
  const drop = useRef<HTMLButtonElement>(null)
  const isUsed = uploads.length > 0

  return (
    <Drawer open onOpenChange={onClose}>
      <Drawer.Content
        className="sfs-side-drawer"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          drop.current?.focus()
        }}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">{t("storefrontStudio.uploads.title")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          <FileDrop ref={drop} onFiles={(files) => queue.add(files)} />
          <UploadList
            queue={queue}
            uploads={uploads}
            onLastGone={() => drop.current?.focus()}
          />
          {isUsed && (
            <div className="sfs-tip bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border">
              <span aria-hidden className="sfs-tip-bar" />
              <p className="sfs-notice-text">
                {t("storefrontStudio.uploads.altText")}
              </p>
            </div>
          )}
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant={isUsed ? "primary" : "secondary"}
            onClick={onClose}
          >
            {t(
              isUsed
                ? "storefrontStudio.uploads.close"
                : "storefrontStudio.dialog.cancel"
            )}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}
