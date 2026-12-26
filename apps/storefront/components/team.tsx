import type { Block, Image, Item } from "medusa-storefront-studio-react"

type MemberFields = { name: string; role: string; photo: Image | null }

/** The fields that the store gave this block in its Medusa config. */
export type TeamFields = { heading: string; members: Item<MemberFields>[] }

export function Team({ fields }: Block<TeamFields>) {
  const { heading, members } = fields
  return (
    <section className="team">
      {heading && <h2>{heading}</h2>}
      <ul>
        {members.map(({ id, fields: { name, role, photo } }) => (
          <li key={id}>
            {photo && (
              <img
                src={photo.url}
                alt={photo.alt}
                // The browser keeps the place free, so the page does not jump.
                width={photo.width ?? undefined}
                height={photo.height ?? undefined}
              />
            )}
            <h3>{name}</h3>
            {role && <p>{role}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
