import { DocumentText } from "@medusajs/icons"
import { Container, Heading } from "@medusajs/ui"
import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { useParams } from "react-router-dom"
import { useDefinitionTexts } from "../lib/texts/definitions"
import { useDefinitions } from "../lib/api/entries"
import { EntryList } from "./entry-list"
import { EmptyList, ListFailure, ListLoading } from "./list-parts"

/** The type with the name, if the store has added one. */
const useStoreType = (type: string) => {
  const query = useDefinitions()
  const definition = query.data?.content_types.find(
    (known) => known.type === type && known.plural != null
  )
  return { query, definition }
}

/**
 * The entries of a type that the store adds, by the name in the address, and the
 * editor over them. An old address can have the name of a type that is gone.
 */
export const ContentTypeList = ({
  type,
  children,
}: {
  type: string
  children: ReactNode
}) => {
  const { t } = useTranslation()
  const { query, definition } = useStoreType(type)
  const { pluralOf } = useDefinitionTexts("content_types")
  if (definition) {
    return (
      <>
        <EntryList type={type} title={pluralOf(definition)} />
        {children}
      </>
    )
  }
  return (
    <Container className="p-0">
      <div className="sfs-list-header">
        <Heading>{t("storefrontStudio.menu.content")}</Heading>
      </div>
      {query.data ? (
        <EmptyList
          icon={DocumentText}
          title={t("storefrontStudio.content.unknownType.title")}
          text={t("storefrontStudio.content.unknownType.text", { type })}
        />
      ) : query.isError ? (
        <ListFailure
          text={t("storefrontStudio.content.error")}
          failed={query}
        />
      ) : (
        <ListLoading text={t("storefrontStudio.content.loading")} />
      )}
    </Container>
  )
}

/** What the entries of the type that is open are called, for the breadcrumb. */
export const ContentTypeTitle = () => {
  const { t } = useTranslation()
  const { type = "" } = useParams()
  const { query, definition } = useStoreType(type)
  const { pluralOf } = useDefinitionTexts("content_types")
  return (
    <>
      {definition
        ? pluralOf(definition)
        : query.isPending
          ? "…"
          : t("storefrontStudio.menu.content")}
    </>
  )
}
