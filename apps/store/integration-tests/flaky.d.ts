type KnownFlaky = { test: string; why: string; since: string }

export function judge(
  tests: string[],
  list?: KnownFlaky[]
): { isFailed: boolean; text: string }
