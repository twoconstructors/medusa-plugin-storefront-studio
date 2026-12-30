import type { NextConfig } from "next"

const config: NextConfig = {
  logging: {
    // `next dev` prints each address, and this one has the preview's token.
    incomingRequests: { ignore: [/^\/preview/] },
    // And each call of the contact form, with what the visitor wrote.
    serverFunctions: false,
  },
  // `next dev` would write an AGENTS.md. This repository has its own.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
    // The cache of `lib/medusa.ts` only in memory. Next.js forgets on a restart
    // what was dropped, and would show the old content from the disk again.
    isrFlushToDisk: false,
  },
}

export default config
