import { Button } from "@medusajs/ui"
import type { ReactNode } from "react"
import { Link, type LinkProps } from "react-router-dom"
import { ActionButton } from "./action-button"

/** A link that looks like a button, and a disabled button with the reason without it. */
export const LinkButton = ({
  id,
  to,
  reason,
  children,
}: {
  id: string
  to: LinkProps["to"]
  /** Why it cannot be used, if it cannot. */
  reason: string | undefined
  children: ReactNode
}) =>
  reason === undefined ? (
    <Button size="small" variant="secondary" asChild>
      <Link id={id} to={to}>
        {children}
      </Link>
    </Button>
  ) : (
    <ActionButton
      id={id}
      variant="secondary"
      reason={reason}
      onClick={() => undefined}
    >
      {children}
    </ActionButton>
  )
