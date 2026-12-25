/** The texts of an entry's draft in one language of the store. */
export type LanguageStatus = {
  locale: string
  /** Whether the entry is on in the language. */
  is_enabled: boolean
  total: number
  /** Without a translation. */
  missing: number
  /** Translated from another wording than the current one. */
  outdated: number
}

/** The values that the list's parameter `translations` takes, as it has them. */
export const translationStates = ["ready", "incomplete", "not_started"] as const

export type TranslationState = (typeof translationStates)[number]

/** Whether it has texts, and none of them is translated. */
export const isNotStarted = ({ total, missing }: LanguageStatus): boolean =>
  total > 0 && missing === total

/**
 * All languages of an entry in one, by the same rules as the list's filter. A
 * language that is off for the entry does not count, so an entry that is off in
 * all of them is ready.
 */
export function sumUp(status: LanguageStatus[]): {
  state: TranslationState
  /** How many of the languages that are on are ready. */
  ready: number
  on: number
  needWork: LanguageStatus[]
} {
  const on = status.filter(({ is_enabled }) => is_enabled)
  const needWork = on.filter(
    ({ missing, outdated }) => missing > 0 || outdated > 0
  )
  return {
    state:
      needWork.length === 0
        ? "ready"
        : on.every(isNotStarted)
          ? "not_started"
          : "incomplete",
    ready: on.length - needWork.length,
    on: on.length,
    needWork,
  }
}
