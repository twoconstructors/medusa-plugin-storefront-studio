import { Button, Prompt } from "@medusajs/ui"
import { useState, type ReactNode } from "react"

/**
 * Asks before something is lost that is only on this screen, or before the editor
 * replaces what it has. A change from a list is asked for with `ConfirmDialog`.
 * Afterwards the keyboard is where it was, unless that is gone.
 */
export const AskPrompt = ({
  title,
  text,
  cancel,
  action,
  isDangerous = true,
  focusAfter,
  onCancel,
  onConfirm,
}: {
  title: string
  /** Several paragraphs have a space between them. */
  text: ReactNode
  /** The label of the button that changes nothing. */
  cancel: string
  /** The label of the button that goes on. */
  action: string
  /** Not when what is lost can be had again. */
  isDangerous?: boolean
  /** Where the keyboard goes instead, such as when a menu asked, which is gone. */
  focusAfter?: () => HTMLElement | null
  onCancel: () => void
  onConfirm: () => void
}) => {
  const [focused] = useState(() => document.activeElement)

  return (
    <Prompt open onOpenChange={onCancel}>
      <Prompt.Content
        className="sfs-ask"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          const target = focusAfter ? focusAfter() : focused
          if (target instanceof HTMLElement) {
            target.focus()
          }
        }}
      >
        <Prompt.Header>
          <Prompt.Title>{title}</Prompt.Title>
          <Prompt.Description asChild>
            <div className="flex flex-col gap-y-4">{text}</div>
          </Prompt.Description>
        </Prompt.Header>
        <Prompt.Footer>
          <Prompt.Cancel type="button">{cancel}</Prompt.Cancel>
          <Button
            type="button"
            size="small"
            variant={isDangerous ? "danger" : "primary"}
            onClick={onConfirm}
          >
            {action}
          </Button>
        </Prompt.Footer>
      </Prompt.Content>
    </Prompt>
  )
}
