import { Photo } from "@medusajs/icons"

/** The image that stands for an entry, beside its title, such as the cover of a post. */
export const EntryPicture = ({ url }: { url: string | null | undefined }) => (
  <span className="sfs-entry-picture bg-ui-bg-component text-ui-fg-muted">
    {url ? (
      // The title is beside it.
      <img src={url} alt="" loading="lazy" decoding="async" />
    ) : (
      <Photo aria-hidden />
    )}
  </span>
)
