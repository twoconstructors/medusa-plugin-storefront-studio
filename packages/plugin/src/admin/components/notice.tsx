import { ExclamationCircle } from "@medusajs/icons"
import { clx } from "@medusajs/ui"
import type { ComponentProps } from "react"

/**
 * What is wrong, above the editor's form. Medusa's `Alert` is grey with a filled
 * icon, and has no variant that looks as this was drawn.
 */
export const Notice = ({
  className,
  children,
  ...props
}: ComponentProps<"div">) => (
  <div
    {...props}
    className={clx("sfs-notice txt-compact-small rounded-lg", className)}
  >
    <ExclamationCircle aria-hidden className="shrink-0" />
    <div className="sfs-notice-text">{children}</div>
  </div>
)
