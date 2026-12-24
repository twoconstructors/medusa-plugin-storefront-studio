import type { NextConfig } from "next"

const config: NextConfig = {
  logging: {
    // `next dev` prints each address, and this one has the preview's token.
    incomingRequests: { ignore: [/^\/preview/] },
  },
  // `next dev` would write an AGENTS.md. This repository has its own.
  agentRules: false,
  experimental: { agentUpgrade: false },
}

export default config
