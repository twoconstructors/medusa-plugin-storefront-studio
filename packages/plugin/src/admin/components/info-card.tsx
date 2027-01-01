import type { ReactNode } from "react"

/** What is somewhere else, with the way there. */
export const InfoCard = ({
  icon,
  title,
  text,
  action,
}: {
  icon: ReactNode
  title: string
  text: string
  action?: ReactNode
}) => (
  <div className="sfs-info-card bg-ui-bg-component shadow-elevation-card-rest rounded-lg">
    <span aria-hidden className="flex shrink-0 text-ui-fg-muted">
      {icon}
    </span>
    <div className="sfs-info-text">
      <span className="txt-compact-small-plus text-ui-fg-base">{title}</span>
      <span className="sfs-hint text-ui-fg-muted">{text}</span>
    </div>
    {action}
  </div>
)
