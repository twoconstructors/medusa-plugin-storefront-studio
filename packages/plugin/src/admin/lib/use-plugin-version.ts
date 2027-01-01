import { useQuery } from "@tanstack/react-query"
import { sdk } from "./sdk"

export type PluginVersion = {
  /** The installed one. */
  version: string
  /** `null` when there is none, or when it is not known. */
  newer_version: string | null
  /** When npm said so, or `null` when it did not. */
  checked_at: string | null
}

export const usePluginVersion = () =>
  useQuery({
    // Not below `QUERY_KEY`: a change of content loads that again, and this can ask npm.
    queryKey: ["storefront-studio-version"],
    queryFn: () => sdk.client.fetch<PluginVersion>("/admin/content/version"),
    // Without a connection, an error now and not a wait until there is one.
    networkMode: "always",
  })
