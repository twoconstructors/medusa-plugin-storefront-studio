import { Drawer, Heading, Input, Text } from "@medusajs/ui"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { useDefinitionTexts } from "../lib/definitions"

/** Offers the blocks that there are. Whoever opens it moves the focus after it. */
export const AddBlockDrawer = ({
  blockTypes,
  onChoose,
  onClose,
}: {
  blockTypes: DefinitionDescription[]
  onChoose: (definition: DefinitionDescription) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const { labelOf, descriptionOf } = useDefinitionTexts("block_types")
  const [search, setSearch] = useState("")
  const searchInput = useRef<HTMLInputElement>(null)

  const words = search.toLowerCase().split(/\s+/)
  const options = blockTypes
    .map((definition) => ({
      definition,
      label: labelOf(definition),
      description: descriptionOf(definition),
    }))
    .filter(({ label, description }) => {
      const text = `${label} ${description}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })

  return (
    <Drawer open onOpenChange={onClose}>
      <Drawer.Content
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          searchInput.current?.focus()
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading>{t("storefrontStudio.editor.blocks.drawer.title")}</Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          <Input
            ref={searchInput}
            type="search"
            autoComplete="off"
            aria-label={t("storefrontStudio.editor.blocks.drawer.search")}
            placeholder={t("storefrontStudio.editor.blocks.drawer.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <ul className="flex flex-col gap-y-2">
            {options.map(({ definition, label, description }) => (
              <li key={definition.type}>
                <button
                  type="button"
                  className="sfs-block-option bg-ui-bg-component shadow-elevation-card-rest hover:bg-ui-bg-component-hover transition-fg flex flex-col gap-y-1 rounded-lg px-4 py-3 outline-hidden focus-visible:shadow-borders-focus"
                  onClick={() => onChoose(definition)}
                >
                  <Text size="small" leading="compact" weight="plus" as="span">
                    {label}
                  </Text>
                  <Text size="small" as="span" className="text-ui-fg-subtle">
                    {description}
                  </Text>
                </button>
              </li>
            ))}
          </ul>
          <Text
            size="small"
            className="text-ui-fg-muted"
            role="status"
          >
            {options.length === 0 &&
              t("storefrontStudio.editor.blocks.drawer.noResults")}
          </Text>
        </Drawer.Body>
      </Drawer.Content>
    </Drawer>
  )
}
