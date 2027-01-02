import { ChevronRight, CogSixTooth } from "@medusajs/icons"
import {
  Button,
  clx,
  Drawer,
  Heading,
  Input,
  Skeleton,
  toast,
} from "@medusajs/ui"
import { useEffect, useEffectEvent, useId, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLocation, useNavigate } from "react-router-dom"
import type { ContentError } from "../../definitions"
import { useContentPermissions } from "../lib/api/content-permissions"
import { useDefinitions } from "../lib/api/entries"
import { changesOf, fileSize, type TypedTexts } from "../lib/draft/image-form"
import {
  useOpenedImage,
  useSaveImage,
  useUserId,
  type OpenedImage,
} from "../lib/api/images"
import { useLanguages } from "../lib/api/languages"
import { iconOf } from "../lib/link-kinds"
import { editorPath, MEDIA_PATH } from "../lib/sections"
import { withShortNames } from "../lib/texts/short-names"
import { useDiscardGuard } from "../lib/hooks/use-discard-guard"
import { toLocale } from "../lib/texts/use-edited-at"
import { isMissing, isRefusal } from "../lib/api/errors"
import { useImageFailureText } from "../lib/texts/use-image-failure-text"
import { useOriginalText } from "../lib/texts/use-original-text"
import { asShown, useEntryNames } from "../lib/texts/use-page-title"
import { ActionButton } from "./action-button"
import { AskPrompt } from "./ask-prompt"
import { DeleteImageDialog } from "./delete-image-dialog"
import { FormField } from "./form-field"
import { imageLinkId } from "./image-grid"
import { LanguageSelect, LoadLanguages } from "./language-select"
import { LoadFailure } from "./load-failure"
import { UPLOAD_BUTTON_ID } from "./media-library"
import { FocusedNotice } from "./notice"

/**
 * An image of the library, over the list that it was opened from: what it is
 * called, what it shows, in every language, and where it is used.
 */
export const ImageDrawer = ({ imageId }: { imageId: string }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { search } = useLocation()
  const opened = useOpenedImage(imageId)
  const image = opened.data
  // What the form says about the image. Without an answer, it does without, and
  // stays when they are loaded again: it has what was typed.
  const languages = useLanguages()
  const definitions = useDefinitions()
  const user = useUserId()
  const isLoading = [languages, definitions, user].some(
    ({ isFetched }) => !isFetched
  )
  /** The dialog takes the drawer's place, and gives it back. */
  const [isDeleting, setDeleting] = useState(false)
  const hidden = isDeleting ? "sfs-out-of-sight" : undefined

  const close = () =>
    void navigate({ pathname: MEDIA_PATH, search }, { replace: true })

  return (
    <Drawer open onOpenChange={close}>
      <Drawer.Content
        className={clx("sfs-side-drawer", hidden)}
        overlayProps={{ className: hidden }}
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          // It is not in the list after a delete, and with some filters.
          const back =
            document.getElementById(imageLinkId(imageId)) ??
            document.getElementById(UPLOAD_BUTTON_ID)
          back?.focus()
        }}
      >
        <Drawer.Header className="sfs-image-title">
          <Drawer.Title asChild>
            <Heading level="h2" className="sfs-cut">
              {image
                ? asShown(image.name)
                : t("storefrontStudio.media.image.title")}
            </Heading>
          </Drawer.Title>
        </Drawer.Header>
        {image && !isLoading ? (
          <OpenedImageForm
            image={image}
            isGone={isMissing(opened.error)}
            languages={languages}
            types={definitions.data?.content_types}
            userId={user.data}
            isDeleting={isDeleting}
            onDeleting={setDeleting}
            onClose={close}
          />
        ) : opened.isError && !image ? (
          <LoadFailure
            texts="storefrontStudio.media.image"
            error={opened.error}
            isFetching={opened.isFetching}
            onRetry={() => void opened.refetch()}
            onClose={close}
          />
        ) : (
          <Loading />
        )}
      </Drawer.Content>
    </Drawer>
  )
}

const Loading = () => {
  const { t } = useTranslation()
  return (
    <Drawer.Body role="status" className="sfs-drawer-body">
      <span className="sr-only">{t("storefrontStudio.media.image.loading")}</span>
      <Skeleton className="sfs-opened-image" />
      <Skeleton style={{ height: 56 }} />
      <Skeleton style={{ height: 56 }} />
    </Drawer.Body>
  )
}

type ContentTypes = NonNullable<
  ReturnType<typeof useDefinitions>["data"]
>["content_types"]

const OpenedImageForm = ({
  image,
  isGone: isKnownGone,
  languages: languagesQuery,
  types,
  userId,
  isDeleting,
  onDeleting,
  onClose,
}: {
  image: OpenedImage
  /** Whether it was deleted after it was opened. */
  isGone: boolean
  languages: ReturnType<typeof useLanguages>
  types: ContentTypes | undefined
  userId: string | undefined
  isDeleting: boolean
  onDeleting: (isDeleting: boolean) => void
  onClose: () => void
}) => {
  const { t } = useTranslation()
  const failureText = useImageFailureText()
  const languages = languagesQuery.data && withShortNames(languagesQuery.data)
  const originalText = useOriginalText(languages?.original?.name)
  const save = useSaveImage(image)
  const isGone = isKnownGone || isMissing(save.error)
  const { reasonNotTo } = useContentPermissions("file")
  const notToSave = reasonNotTo("update")
  const notToDelete = reasonNotTo("delete")
  const isReadOnly = save.isPending || isGone || notToSave !== undefined

  /** `locale` is missing for the original. */
  const [form, setForm] = useState<TypedTexts & { locale?: string }>({})
  const language = languages?.languages.find(({ code }) => code === form.locale)
  // The store can remove a language at any time. Its text is not the original's.
  const typed: TypedTexts = form.locale === language?.code ? form : {}
  const changes = changesOf(image, typed, language?.code)
  // Without a change, too, when nobody knows what the last save has done.
  const isUnsaved =
    !isGone && (save.isUnknown || Object.keys(changes).length > 0)
  const unsaved = t(
    save.isUnknown
      ? "storefrontStudio.media.image.unsure"
      : "storefrontStudio.media.image.unsaved"
  )
  const guard = useDiscardGuard({ isUnsaved, isSaving: save.isPending })
  /** The language that someone chose while something is not saved. */
  const [asked, setAsked] = useState<{ locale: string | undefined }>()
  /** Whether a delete was refused, because someone had started to use it. */
  const [wasInUse, setWasInUse] = useState(false)

  const type = (texts: TypedTexts) => {
    setForm({ ...typed, ...texts, locale: language?.code })
    setWasInUse(false)
    save.reset()
  }
  const changeLanguage = (locale: string | undefined) => {
    setAsked(undefined)
    // The server can have the texts already, and they would seem to be dropped.
    if (save.isPending) {
      return
    }
    setForm({ locale })
    setWasInUse(false)
    if (save.isUnknown) {
      save.refresh()
    }
    save.reset()
  }
  const submit = () => {
    if (isReadOnly) {
      return
    }
    if (!isUnsaved) {
      onClose()
      return
    }
    setAsked(undefined)
    setWasInUse(false)
    save.mutate(
      { typed, locale: language?.code },
      {
        onSuccess: () => {
          toast.success(
            t("storefrontStudio.media.image.saved", {
              name: asShown(typed.name ?? image.name),
            })
          )
          guard.finish(onClose)
        },
      }
    )
  }

  const nameInput = useRef<HTMLInputElement>(null)
  const nameError: ContentError | undefined =
    changes.name !== undefined &&
    isRefusal(save.error) &&
    ["required", "too_long"].includes(save.error.code ?? "")
      ? {
          path: "name",
          // A page has no `too_long`. Its text is the server's message.
          code: save.error.code as ContentError["code"],
          message: save.error.message,
        }
      : undefined
  const focusRefusedName = useEffectEvent(() => {
    if (nameError) {
      nameInput.current?.focus()
    }
  })
  useEffect(() => focusRefusedName(), [save.error])

  const deleteButton = useRef<HTMLButtonElement>(null)
  const inUseId = useId()
  const isInUse = image.used_in.length > 0
  const canDelete =
    !isInUse && !save.isPending && notToDelete === undefined

  let notice: string | undefined
  if (isGone) {
    notice = t("storefrontStudio.media.image.deleted")
  } else if (save.error && !nameError) {
    notice = failureText(save)
  } else if (wasInUse && !language) {
    notice = t("storefrontStudio.media.image.startedUse")
  }

  return (
    <>
      <form
        className="sfs-image-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          submit()
        }}
      >
        <Drawer.Body className="sfs-drawer-body">
          {notice !== undefined && (
            <FocusedNotice key={`${notice}${save.submittedAt}`}>
              {notice}
            </FocusedNotice>
          )}
          {!isGone && languages && languages.languages.length > 0 && (
            <LanguageSelect
              className="sfs-image-language"
              align="start"
              languages={languages}
              current={language?.code}
              isDisabled={save.isPending}
              onChoose={(locale) => {
                if (isUnsaved) {
                  setAsked({ locale })
                } else {
                  changeLanguage(locale)
                }
              }}
            />
          )}
          {!languages && (
            <div>
              <LoadLanguages
                isLoading={languagesQuery.isFetching}
                onLoad={() => void languagesQuery.refetch()}
              />
            </div>
          )}
          <div className="sfs-opened-image bg-ui-bg-component shadow-elevation-card-rest rounded-lg">
            <img src={image.url} alt={image.alt} />
          </div>
          {!language && (
            <FormField
              label={t("storefrontStudio.media.image.name")}
              error={nameError}
            >
              {(control) => (
                <Input
                  {...control}
                  ref={nameInput}
                  className="sfs-input"
                  autoComplete="off"
                  readOnly={isReadOnly}
                  value={typed.name ?? image.name}
                  onChange={(event) => type({ name: event.target.value })}
                />
              )}
            </FormField>
          )}
          <FormField
            // Or the browser's own undo would bring back the other language.
            key={language?.code}
            label={t("storefrontStudio.media.image.alt")}
            isOptional={!language}
            error={undefined}
            hint={t("storefrontStudio.media.image.altHint")}
            original={
              language &&
              (image.alt === ""
                ? originalText("empty")
                : originalText("text", { text: image.alt }))
            }
          >
            {(control) => (
              <Input
                {...control}
                className="sfs-input"
                autoComplete="off"
                lang={language?.code}
                placeholder={t("storefrontStudio.media.image.altExample")}
                readOnly={isReadOnly}
                value={
                  typed.alt ??
                  (language
                    ? (image.translations[language.code] ?? "")
                    : image.alt)
                }
                onChange={(event) => type({ alt: event.target.value })}
              />
            )}
          </FormField>
          {!language && !isGone && (
            <>
              <UsedIn entries={image.used_in} types={types} />
              <Facts image={image} userId={userId} />
            </>
          )}
        </Drawer.Body>
        {/* For the Enter key in a field. */}
        <button type="submit" hidden />
        <Drawer.Footer>
          {!language && !isGone && (
            <div className="sfs-image-delete">
              <ActionButton
                ref={deleteButton}
                variant={canDelete ? "transparent" : "secondary"}
                className={canDelete ? "sfs-error" : undefined}
                // That it is in use is said beside it.
                reason={isInUse ? undefined : notToDelete}
                isBusy={!canDelete}
                aria-describedby={isInUse ? inUseId : undefined}
                onClick={() => {
                  setWasInUse(false)
                  onDeleting(true)
                }}
              >
                {t("storefrontStudio.media.image.delete")}
              </ActionButton>
              {isInUse && (
                <span id={inUseId} className="sfs-hint text-ui-fg-muted">
                  {t("storefrontStudio.media.image.inUse")}
                </span>
              )}
            </div>
          )}
          <Button
            type="button"
            size="small"
            variant="secondary"
            disabled={save.isPending}
            onClick={onClose}
          >
            {t(
              isGone
                ? "storefrontStudio.dialog.close"
                : "storefrontStudio.dialog.cancel"
            )}
          </Button>
          {!isGone && (
            <ActionButton
              reason={notToSave}
              isLoading={save.isPending}
              onClick={submit}
            >
              {t("storefrontStudio.media.image.save")}
            </ActionButton>
          )}
        </Drawer.Footer>
      </form>
      {isDeleting && (
        <DeleteImageDialog
          image={image}
          types={types}
          onDeleted={() => guard.finish(onClose)}
          onClose={(isRefused) => {
            setWasInUse(isRefused)
            onDeleting(false)
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // Unless the notice has the focus, which says why it was refused.
            if (!document.activeElement?.closest(".sfs-notice")) {
              deleteButton.current?.focus()
            }
          }}
        />
      )}
      {guard.isAsking && (
        <AskPrompt
          title={t("storefrontStudio.editor.leave.title")}
          text={unsaved}
          cancel={t("storefrontStudio.editor.leave.stay")}
          action={t("storefrontStudio.editor.leave.leave")}
          onCancel={guard.stay}
          onConfirm={guard.leave}
        />
      )}
      {asked && !save.isPending && (
        <AskPrompt
          title={t("storefrontStudio.media.image.changeLanguage.title")}
          text={unsaved}
          cancel={t("storefrontStudio.editor.leave.stay")}
          action={t("storefrontStudio.media.image.changeLanguage.action")}
          focusAfter={() => document.querySelector(".sfs-image-language button")}
          onCancel={() => setAsked(undefined)}
          onConfirm={() => changeLanguage(asked.locale)}
        />
      )}
    </>
  )
}

/**
 * The pages, the descriptions of products and the site settings, each with a way to
 * its editor.
 */
const UsedIn = ({
  entries,
  types,
}: {
  entries: OpenedImage["used_in"]
  types: ContentTypes | undefined
}) => {
  const { t } = useTranslation()
  const names = useEntryNames(entries, types)
  const titleId = useId()

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-y-2">
      <div className="flex items-center justify-between gap-x-2">
        <h3 id={titleId} className="txt-compact-small-plus text-ui-fg-base">
          {t("storefrontStudio.media.image.usedIn")}
        </h3>
        {entries.length > 0 && (
          <span className="sfs-hint text-ui-fg-muted">
            {t("storefrontStudio.media.image.places", {
              count: entries.length,
            })}
          </span>
        )}
      </div>
      {entries.length === 0 ? (
        <p className="txt-compact-small text-ui-fg-muted">
          {t("storefrontStudio.media.image.notUsed")}
        </p>
      ) : (
        <ul className="sfs-image-uses shadow-elevation-card-rest rounded-lg">
          {entries.map((entry, index) => {
            const { name = "", kind } = names[index] ?? {}
            const Icon =
              entry.type === "settings" ? CogSixTooth : iconOf(entry.type)
            return (
              <li key={entry.id}>
                <Link
                  to={editorPath(entry)}
                  className="txt-compact-small outline-hidden"
                >
                  <span aria-hidden className="shrink-0 text-ui-fg-muted">
                    <Icon />
                  </span>
                  <span className="sfs-cut font-medium text-ui-fg-base">
                    {name}
                  </span>{" "}
                  <span className="shrink-0 text-ui-fg-muted">{kind}</span>
                  <ChevronRight
                    aria-hidden
                    className="shrink-0 text-ui-fg-muted"
                  />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** What nobody can change: how large it is, and who uploaded it when. */
const Facts = ({
  image: { width, height, size, created_at, created_by },
  userId,
}: {
  image: OpenedImage
  userId: string | undefined
}) => {
  const { t, i18n } = useTranslation()
  const locale = toLocale(i18n.language)
  const { value, unit } = fileSize(size)
  const file = t(`storefrontStudio.media.image.${unit}`, {
    count: value,
    size: new Intl.NumberFormat(locale).format(value),
  })
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
    new Date(created_at)
  )
  const uploaded =
    created_by === null
      ? date
      : created_by.id === userId
        ? t("storefrontStudio.media.image.uploadedByYou", { date })
        : t("storefrontStudio.media.image.uploadedBy", {
            date,
            name: created_by.name,
          })

  return (
    <dl className="sfs-image-facts txt-compact-small">
      <dt>{t("storefrontStudio.media.image.size")}</dt>
      <dd>
        {width === null || height === null
          ? file
          : t("storefrontStudio.media.image.measures", {
              width,
              height,
              size: file,
            })}
      </dd>
      <dt>{t("storefrontStudio.media.uploaded")}</dt>
      <dd>{uploaded}</dd>
    </dl>
  )
}
