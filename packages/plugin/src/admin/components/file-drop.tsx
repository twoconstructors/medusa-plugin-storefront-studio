import { ArrowDownTray } from "@medusajs/icons"
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type DragEvent,
  type ReactNode,
  type Ref,
} from "react"
import { useTranslation } from "react-i18next"
import { imageTypes } from "../../images/formats"
import type { ChosenFile } from "../lib/api/upload-queue"

/**
 * Takes files, chosen by a click or dropped on what gets `target`, and images unless
 * `accept` says otherwise. What the files really are is for the server to say. Render
 * `input` next to it.
 */
export function useFileDrop(
  onFiles: (files: ChosenFile[]) => void,
  {
    accept = imageTypes.join(","),
    isSingle = false,
    isOff = false,
  }: {
    accept?: string
    isSingle?: boolean
    /** For a user who may not send any. A file that is dropped goes nowhere then. */
    isOff?: boolean
  } = {}
): {
  /** Whether files are held over it. */
  isOver: boolean
  target: Pick<
    ComponentProps<"div">,
    "onDragEnter" | "onDragOver" | "onDragLeave" | "onDrop"
  >
  input: ReactNode
  /** Opens the browser's own dialog. */
  choose: () => void
} {
  const [isOver, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  // A file that misses its place would open in the tab instead of the admin,
  // and end the uploads that run.
  useEffect(() => {
    const keepTab = (event: globalThis.DragEvent) => {
      if (event.dataTransfer && !event.defaultPrevented && hasFiles(event)) {
        event.preventDefault()
        event.dataTransfer.dropEffect = "none"
      }
    }
    window.addEventListener("dragover", keepTab)
    window.addEventListener("drop", keepTab)
    return () => {
      window.removeEventListener("dragover", keepTab)
      window.removeEventListener("drop", keepTab)
    }
  }, [])

  const hold = (event: DragEvent) => {
    if (!isOff && hasFiles(event)) {
      event.preventDefault()
      event.dataTransfer.dropEffect = "copy"
      setOver(true)
    }
  }

  return {
    isOver,
    target: {
      onDragEnter: hold,
      onDragOver: hold,
      onDragLeave: ({ currentTarget, relatedTarget }) => {
        if (!currentTarget.contains(relatedTarget as Node | null)) {
          setOver(false)
        }
      },
      onDrop: (event) => {
        setOver(false)
        if (!isOff && hasFiles(event)) {
          event.preventDefault()
          onFiles(droppedFiles(event.dataTransfer))
        }
      },
    },
    input: (
      <input
        ref={input}
        hidden
        type="file"
        multiple={!isSingle}
        accept={accept}
        onChange={({ target }) => {
          onFiles([...(target.files ?? [])].map((file) => ({ file })))
          // Or the same file could not be chosen again.
          target.value = ""
        }}
      />
    ),
    choose: () => input.current?.click(),
  }
}

/** Not a text or a link that is dragged. */
const hasFiles = ({
  dataTransfer,
}: {
  dataTransfer: DataTransfer | null
}): boolean => dataTransfer?.types.includes("Files") ?? false

/** A browser gives a folder as a file that cannot be read. */
const droppedFiles = ({ items }: DataTransfer): ChosenFile[] =>
  [...items].flatMap((item): ChosenFile[] => {
    const entry = item.webkitGetAsEntry?.()
    if (entry?.isDirectory) {
      return [{ file: new File([], entry.name), isFolder: true }]
    }
    const file = item.getAsFile()
    return file ? [{ file }] : []
  })

/** The place for files above a list of uploads. */
export const FileDrop = ({
  ref,
  onFiles,
}: {
  ref?: Ref<HTMLButtonElement>
  onFiles: (files: ChosenFile[]) => void
}) => {
  const { isOver, target, input, choose } = useFileDrop(onFiles)
  return (
    <div {...target}>
      <DropButton
        ref={ref}
        texts="storefrontStudio.uploads"
        isOver={isOver}
        onClick={choose}
      />
      {input}
    </div>
  )
}

/** What shows that files can be dropped, and opens the browser's dialog for them. */
export const DropButton = ({
  ref,
  texts,
  isOver,
  onClick,
}: {
  ref?: Ref<HTMLButtonElement>
  /** The key above `title`, `drop` and `accepted`. */
  texts: string
  isOver: boolean
  onClick: () => void
}) => {
  const { t } = useTranslation()
  const acceptedId = useId()
  return (
    <div className="flex flex-col gap-y-2">
      <button
        ref={ref}
        type="button"
        aria-describedby={acceptedId}
        data-over={isOver}
        className="sfs-drop flex w-full flex-col items-center bg-ui-bg-component transition-fg outline-hidden focus-visible:shadow-borders-focus"
        onClick={onClick}
      >
        <span className="txt-compact-small-plus flex items-center gap-x-2 text-ui-fg-base">
          <ArrowDownTray aria-hidden className="text-ui-fg-subtle" />
          {t(`${texts}.title`)}
        </span>
        <span className="txt-compact-small text-ui-fg-muted">
          {t(`${texts}.drop`)}
        </span>
      </button>
      <p id={acceptedId} className="sfs-hint text-ui-fg-muted">
        {t(`${texts}.accepted`)}
      </p>
    </div>
  )
}
