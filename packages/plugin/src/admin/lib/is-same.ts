/** Also the order of keys counts, which stays as it is while someone edits. */
export const isSame = (one: unknown, other: unknown) =>
  JSON.stringify(one) === JSON.stringify(other)
