import { sdk } from "./sdk"

export const PLACEMENTS = "/admin/content/placements"

/** The most that one request gives. */
const LIMIT = 100

/** Which entry a sales channel uses in a role, or all others with a `null` channel. */
export type Placement = {
  id: string
  role: string
  sales_channel_id: string | null
  entry_id: string
}

/** All of a role. */
export async function listPlacements(role: string): Promise<Placement[]> {
  const found: Placement[] = []
  for (let offset = 0; ; offset += LIMIT) {
    const { placements, count } = await sdk.client.fetch<{
      placements: Placement[]
      count: number
    }>(PLACEMENTS, { query: { offset, limit: LIMIT } })
    found.push(...placements.filter((placement) => placement.role === role))
    if (offset + LIMIT >= count) {
      return found
    }
  }
}
