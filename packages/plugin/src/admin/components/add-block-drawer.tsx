import { Button, Drawer, Heading, Input, Text } from "@medusajs/ui"
import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import type {
  BlockDescription,
  DefinitionDescription,
} from "../../definitions"
import { isBuiltIn } from "../lib/block-pictures"
import { useDefinitionTexts } from "../lib/texts/definitions"
import { BlockThumbnail } from "./block-picture"

type Option = {
  definition: DefinitionDescription
  label: string
  description: string
}

/**
 * Offers the blocks that there are, but not those that are switched off. Whoever
 * opens it moves the focus after it.
 */
export const AddBlockDrawer = ({
  blockTypes,
  onChoose,
  onClose,
}: {
  blockTypes: BlockDescription[]
  onChoose: (definition: DefinitionDescription) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const { labelOf, descriptionOf } = useDefinitionTexts("block_types")
  const [search, setSearch] = useState("")
  const searchInput = useRef<HTMLInputElement>(null)

  const words = search.toLowerCase().split(/\s+/)
  const offered = blockTypes.filter(({ is_enabled }) => is_enabled)
  const options = offered
    .map((definition) => ({
      definition,
      label: labelOf(definition),
      description: descriptionOf(definition),
    }))
    .filter(({ label, description }) => {
      const text = `${label} ${description}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })
  const own = options.filter(({ definition }) => !isBuiltIn(definition.type))
  const others = options.filter(({ definition }) => isBuiltIn(definition.type))

  return (
    <Drawer open onOpenChange={onClose}>
      <Drawer.Content
        className="sfs-drawer"
        aria-describedby={undefined}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          searchInput.current?.focus()
        }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <Drawer.Header>
          <Drawer.Title asChild>
            <Heading level="h2">
              {t("storefrontStudio.editor.blocks.drawer.title")}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="sfs-drawer-body">
          <Input
            ref={searchInput}
            className="sfs-input"
            type="search"
            autoComplete="off"
            aria-label={t("storefrontStudio.editor.blocks.drawer.search")}
            placeholder={t("storefrontStudio.editor.blocks.drawer.search")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          {others.length > 0 && (
            <BlockGrid options={others} onChoose={onChoose} />
          )}
          {own.length > 0 && (
            <section
              aria-labelledby="sfs-own-blocks"
              className="flex flex-col gap-y-2"
            >
              <Text
                as="p"
                id="sfs-own-blocks"
                size="xsmall"
                leading="compact"
                weight="plus"
                className="text-ui-fg-muted"
              >
                {t("storefrontStudio.editor.blocks.drawer.own")}
              </Text>
              <BlockGrid options={own} onChoose={onChoose} />
            </section>
          )}
          <Text
            size="small"
            leading="compact"
            role="status"
            className={options.length > 0 ? "sr-only" : "text-ui-fg-muted"}
          >
            {options.length === 0 &&
              t(
                `storefrontStudio.editor.blocks.drawer.${offered.length === 0 ? "none" : "noResults"}`
              )}
          </Text>
        </Drawer.Body>
        <Drawer.Footer>
          <Button
            type="button"
            size="small"
            variant="secondary"
            onClick={onClose}
          >
            {t("storefrontStudio.dialog.cancel")}
          </Button>
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  )
}

const BlockGrid = ({
  options,
  onChoose,
}: {
  options: Option[]
  onChoose: (definition: DefinitionDescription) => void
}) => (
  <ul className="sfs-block-grid">
    {options.map(({ definition, label, description }) => (
      <li key={definition.type}>
        <button
          type="button"
          className="sfs-block-option bg-ui-bg-base shadow-elevation-card-rest hover:shadow-elevation-card-hover transition-fg rounded-lg outline-hidden focus-visible:shadow-borders-focus"
          onClick={() => onChoose(definition)}
        >
          <BlockThumbnail type={definition.type} />
          <span className="flex flex-col px-1">
            <Text size="small" leading="compact" weight="plus" as="span">
              {label}
            </Text>
            <span className="sfs-hint text-ui-fg-muted">{description}</span>
          </span>
        </button>
      </li>
    ))}
  </ul>
)
