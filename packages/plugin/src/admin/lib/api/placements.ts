import { MOST_AT_ONCE, readAll, readFrom } from "./request"

export const PLACEMENTS = "/admin/content/placements"

/** Which entry a sales channel uses in a role, or all others with a `null` channel. */
export type Placement = {
  id: string
  role: string
  sales_channel_id: string | null
  entry_id: string
}

/** All of a role. */
export async function listPlacements(role: string): Promise<Placement[]> {
  const all = await readAll(async (offset) => {
    const { placements, count } = await readFrom<{
      placements: Placement[]
      count: number
    }>(PLACEMENTS, { offset, limit: MOST_AT_ONCE })
    return { rows: placements, count }
  })
  return all.filter((placement) => placement.role === role)
}
