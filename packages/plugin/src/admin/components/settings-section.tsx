import type { ComponentProps } from "react"

/** A part of the Settings tab, with a line between it and the one before. */
export const SettingsSection = ({
  id,
  title,
  text,
  children,
  ...props
}: Omit<ComponentProps<"section">, "id" | "title"> & {
  /** Of its heading. */
  id: string
  title: string
  text?: string
}) => (
  <section
    {...props}
    aria-labelledby={id}
    className="sfs-section flex flex-col gap-y-3"
  >
    <div className="flex flex-col pt-1">
      <h2 id={id} className="txt-compact-medium-plus">
        {title}
      </h2>
      {text && <span className="sfs-hint text-ui-fg-muted">{text}</span>}
    </div>
    {children}
  </section>
)
