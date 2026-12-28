import { Button, Container, Heading, Skeleton } from "@medusajs/ui"
import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type RefCallback,
} from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate } from "react-router-dom"
import { labelFromName, useDefinitionTexts } from "../lib/definitions"
import { useDefinitions } from "../lib/entries"
import { useUserId } from "../lib/images"
import { useLanguages } from "../lib/languages"
import {
  useProductOnItsPage,
  type DescriptionInList,
} from "../lib/product-descriptions"
import { takeReturnedFocus } from "../lib/return-focus"
import {
  editorPath,
  medusaProductPath,
  openedFromState,
} from "../lib/sections"
import { textStartOf } from "../lib/text-start"
import { useEditedAt, useWordList } from "../lib/use-edited-at"
import { isRefusal, useErrorText } from "../lib/use-error-text"
import { usePageTitle } from "../lib/use-page-title"
import { useWriteDescription } from "../lib/use-write-description"
import { Notice } from "./notice"
import { StatusMark } from "./status-mark"
import { StudioStyles } from "./studio-styles"
import { TranslationsMark } from "./translations-mark"

/** What Medusa's page knows of its product, and keeps new by itself. */
type PageProduct = { id: string; title: string; description: string | null }

/**
 * "Storefront description" on Medusa's own page of a product: how its rich
 * description is, and the way to the editor.
 */
export const ProductSection = ({ product }: { product: PageProduct }) => {
  const { t } = useTranslation()
  const headingId = useId()
  const known = useProductOnItsPage(product.id)
  const entry = known.product?.entry
  const { actionRef, focusAction } = useActionFocus(
    medusaProductPath(product.id)
  )

  const isForbidden = isRefusal(known.error) && known.error.status === 403
  const content = () => {
    if (known.product) {
      return entry ? (
        <Description entry={entry} />
      ) : (
        <Quiet>
          {t(
            `storefrontStudio.products.section.${
              product.description?.trim() ? "none" : "noneAtAll"
            }`
          )}
        </Quiet>
      )
    }
    if (known.product === null) {
      return <Quiet>{t("storefrontStudio.products.section.gone")}</Quiet>
    }
    if (isForbidden) {
      return <Quiet>{t("storefrontStudio.products.forbidden")}</Quiet>
    }
    return known.error ? (
      <LoadFailed
        ref={actionRef}
        error={known.error}
        isLoading={known.isFetching}
        onRetry={() => {
          // The button goes when it worked.
          focusAction()
          known.refetch()
        }}
      />
    ) : (
      <Loading />
    )
  }

  return (
    <>
      <StudioStyles />
      <Container className="p-0">
        <section aria-labelledby={headingId}>
          <div className="sfs-product-section-header">
            <Heading id={headingId} level="h2">
              {t("storefrontStudio.products.section.title")}
            </Heading>
            {known.product && (
              <div className="sfs-product-section-actions">
                {entry ? (
                  <>
                    <StatusMark status={entry.status} />
                    <EditLink ref={actionRef} entry={entry} />
                  </>
                ) : (
                  <WriteButton
                    ref={actionRef}
                    product={product}
                    onWrite={focusAction}
                  />
                )}
              </div>
            )}
          </div>
          {content()}
        </section>
      </Container>
    </>
  )
}

/**
 * Gives the focus to the section's action after the editor led back here, and after
 * an action that took itself away. Not when the user has gone on to something else.
 */
function useActionFocus(path: string) {
  const action = useRef<HTMLElement>(null)
  const isAwaited = useRef(false)
  // After each render, because the action comes when the description is loaded.
  useEffect(() => {
    if (takeReturnedFocus(path)) {
      isAwaited.current = true
    }
    if (
      isAwaited.current &&
      action.current &&
      !action.current.matches(":disabled")
    ) {
      isAwaited.current = false
      if (document.activeElement === document.body) {
        action.current.focus()
      }
    }
  })
  const actionRef: RefCallback<HTMLElement> = (element) => {
    action.current = element
  }
  return {
    actionRef,
    focusAction: () => {
      isAwaited.current = true
    },
  }
}

const EditLink = ({
  ref,
  entry,
}: {
  ref: RefCallback<HTMLElement>
  entry: DescriptionInList
}) => {
  const { t } = useTranslation()
  const location = useLocation()
  return (
    <Button asChild size="small" variant="secondary">
      <Link
        ref={ref}
        to={editorPath(entry)}
        state={openedFromState(location)}
        aria-label={t("storefrontStudio.products.section.edit")}
      >
        {t("storefrontStudio.products.actions.edit")}
      </Link>
    </Button>
  )
}

const WriteButton = ({
  ref,
  product: { id, title },
  onWrite,
}: {
  ref: RefCallback<HTMLElement>
  product: PageProduct
  onWrite: () => void
}) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { write, isWriting } = useWriteDescription(
    { id, title: usePageTitle()(title) },
    medusaProductPath(id),
    (entry, location) =>
      void navigate(editorPath(entry), { state: openedFromState(location) })
  )
  return (
    <Button
      ref={ref}
      type="button"
      size="small"
      variant="secondary"
      isLoading={isWriting}
      onClick={() => {
        // It is disabled meanwhile, and so loses the focus.
        onWrite()
        write()
      }}
    >
      {t("storefrontStudio.products.actions.write")}
    </Button>
  )
}

const Description = ({ entry }: { entry: DescriptionInList }) => {
  const { t } = useTranslation()
  const languages = useLanguages().data?.languages
  const { draft, translation_status } = entry
  const start = textStartOf(draft.fields.description ?? "")

  return (
    <>
      {start.length > 0 ? (
        <div className="sfs-product-section-text">
          <p className="sfs-text-start">
            {start.map(({ text, isBold }, index) =>
              isBold ? <strong key={index}>{text}</strong> : text
            )}
          </p>
        </div>
      ) : (
        <Quiet>{t("storefrontStudio.products.section.noText")}</Quiet>
      )}
      <dl>
        <Row label={t("storefrontStudio.products.section.blocks")}>
          <BlockNames types={draft.block_types} />
        </Row>
        {translation_status.length > 0 && (
          <Row label={t("storefrontStudio.products.columns.translations")}>
            <TranslationsMark
              status={translation_status}
              languages={languages}
              isInColumn
            />
          </Row>
        )}
        <Row label={t("storefrontStudio.products.columns.edited")}>
          <Edited draft={draft} />
        </Row>
      </dl>
    </>
  )
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="sfs-product-section-row">
    <dt>{label}</dt>
    <dd>{children}</dd>
  </div>
)

/** Each kind of block once, in the order of the description. */
const BlockNames = ({ types }: { types: string[] }) => {
  const { t } = useTranslation()
  const { data, isPending } = useDefinitions()
  const { labelOf } = useDefinitionTexts("block_types")
  const wordList = useWordList()

  if (types.length === 0) {
    return t("storefrontStudio.products.section.noBlocks")
  }
  if (isPending) {
    return <Skeleton className="sfs-product-section-word" />
  }
  const names = [...new Set(types)].map((type) => {
    const definition = data?.block_types.find((block) => block.type === type)
    const name = definition ? labelOf(definition) : labelFromName(type)
    const number = types.filter((other) => other === type).length
    return number === 1
      ? name
      : t("storefrontStudio.products.section.several", { name, number })
  })
  return wordList(names)
}

const Edited = ({
  draft: { saved_at, saved_by },
}: {
  draft: DescriptionInList["draft"]
}) => {
  const { t } = useTranslation()
  const { data: userId, isPending } = useUserId()
  const date = useEditedAt()(new Date(saved_at))
  // Or it would say a name first, and then "you".
  if (isPending || saved_by === null) {
    return date
  }
  return saved_by.id === userId
    ? t("storefrontStudio.products.section.editedByYou", { date })
    : t("storefrontStudio.products.section.editedBy", {
        date,
        name: saved_by.name,
      })
}

const Quiet = ({ children }: { children: ReactNode }) => (
  <p className="sfs-product-section-text">{children}</p>
)

const Loading = () => {
  const { t } = useTranslation()
  return (
    <div role="status" className="sfs-product-section-text">
      <span className="sr-only">
        {t("storefrontStudio.products.section.loading")}
      </span>
      <Skeleton className="sfs-product-section-line" />
      <Skeleton className="sfs-product-section-line" />
    </div>
  )
}

const LoadFailed = ({
  ref,
  error,
  isLoading,
  onRetry,
}: {
  ref: RefCallback<HTMLElement>
  error: unknown
  isLoading: boolean
  onRetry: () => void
}) => {
  const { t } = useTranslation()
  const errorText = useErrorText()
  return (
    <div className="sfs-product-section-text">
      <Notice role="alert" className="sfs-product-section-notice">
        <div className="flex flex-col items-start gap-y-2">
          <p>
            {t("storefrontStudio.products.section.failed")} {errorText(error)}
          </p>
          <Button
            ref={ref}
            type="button"
            size="small"
            variant="secondary"
            isLoading={isLoading}
            onClick={onRetry}
          >
            {t("storefrontStudio.list.tryAgain")}
          </Button>
        </div>
      </Notice>
    </div>
  )
}
