import { Select } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import type { ShownStorefronts } from "../lib/use-storefronts"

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
        size="small"
        value={String(current?.index)}
        onValueChange={(index) => onChoose(Number(index))}
      >
        <Select.Trigger
          aria-label={t("storefrontStudio.editor.preview.storefront")}
        >
          <Select.Value />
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
