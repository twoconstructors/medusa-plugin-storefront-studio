import { clx } from "@medusajs/ui"
import type { ComponentProps } from "react"

/** What to know beside what is done, or with `isWarning` before it is. */
export const Tip = ({
  isWarning = false,
  className,
  children,
  ...props
}: ComponentProps<"div"> & { isWarning?: boolean }) => (
  <div
    {...props}
    className={clx(
      "sfs-tip bg-ui-bg-subtle txt-compact-small text-ui-fg-subtle rounded-lg border",
      className
    )}
  >
    <span
      aria-hidden
      className={clx("sfs-tip-bar", isWarning && "sfs-warning-bar")}
    />
    <div className="sfs-notice-text">{children}</div>
  </div>
)

/** What it is about, in front of the rest. */
export const TipTitle = ({ children }: { children: string }) => (
  <strong className="txt-compact-small-plus text-ui-fg-base">{children}</strong>
)
