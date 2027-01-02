import { BuildingStorefront } from "@medusajs/icons"
import { Select } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ShownStorefronts } from "../lib/api/use-storefronts"

/** Chooses where the preview is shown. With one storefront, there is no choice. */
export const StorefrontSelect = ({
  className,
  storefronts,
  current,
  onChoose,
}: {
  className: string
  storefronts: ShownStorefronts["shown"]
  current: ShownStorefronts["current"]
  onChoose: (index: number) => void
}) => {
  const { t } = useTranslation()
  if (storefronts.length < 2) {
    return null
  }
  return (
    <div className={className}>
      <Select
        value={String(current?.index)}
        onValueChange={(index) => onChoose(Number(index))}
      >
        <Select.Trigger
          aria-label={t("storefrontStudio.editor.preview.storefront")}
        >
          <span className="sfs-storefront-name">
            <BuildingStorefront
              aria-hidden
              className="shrink-0 text-ui-fg-muted"
            />
            <Select.Value />
          </span>
        </Select.Trigger>
        <Select.Content>
          {storefronts.map(({ index, name }) => (
            <Select.Item key={index} value={String(index)}>
              {name}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </div>
  )
}
