import { Button, clx, Tooltip } from "@medusajs/ui"
import { useId, useState, type ComponentProps } from "react"

/**
 * It stays a button that has the focus, also when it cannot be used. The reason
 * is shown beside it to a mouse and to the keyboard, and to a finger that tries.
 */
export const ActionButton = ({
  reason,
  isBusy = false,
  className,
  "aria-describedby": describedBy,
  onClick,
  ...props
}: Omit<ComponentProps<typeof Button>, "onClick"> & {
  /** Why it cannot be used, if it cannot. */
  reason: string | undefined
  /** Whether it was used and is not done yet, which needs no reason. */
  isBusy?: boolean
  onClick: () => void
}) => {
  const [isShown, setShown] = useState(false)
  const reasonId = useId()

  return (
    <>
      <Tooltip
        side="bottom"
        content={reason}
        open={isShown && reason !== undefined}
        onOpenChange={(isOpen) => setShown(isOpen && reason !== undefined)}
      >
        <Button
          {...props}
          type="button"
          size="small"
          className={clx("sfs-action shrink-0", className)}
          // Missing and not `false`, which would be wrong in a form that is switched off.
          aria-disabled={isBusy || reason !== undefined || undefined}
          // While it is shown, the tooltip adds its own text.
          aria-describedby={
            reason === undefined || isShown ? describedBy : reasonId
          }
          // The tooltip misses a hover after its button was scrolled away from
          // under the mouse, because no event tells it that the mouse left.
          onPointerEnter={({ pointerType }) => {
            if (reason !== undefined && pointerType !== "touch") {
              setShown(true)
            }
          }}
          onClick={(event) => {
            if (reason !== undefined) {
              // Or the click would hide it again.
              event.preventDefault()
              setShown(true)
            } else if (!isBusy) {
              onClick()
            }
          }}
        />
      </Tooltip>
      <span id={reasonId} className="sr-only">
        {reason}
      </span>
    </>
  )
}
