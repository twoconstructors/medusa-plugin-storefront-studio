import { ExclamationCircle } from "@medusajs/icons"
import { clx } from "@medusajs/ui"
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react"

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

/** It takes the focus, because it can be above what is in sight. */
export const FocusedNotice = ({ children }: { children: ReactNode }) => {
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => notice.current?.focus(), [])
  return (
    <Notice
      ref={notice}
      role="alert"
      tabIndex={-1}
      className="sfs-image-notice outline-hidden"
    >
      {children}
    </Notice>
  )
}
