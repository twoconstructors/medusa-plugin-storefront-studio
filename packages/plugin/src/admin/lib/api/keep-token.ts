import { isRefusal } from "../texts/use-error-text"

/**
 * How old a token gets before the next one is asked for, in milliseconds. It is
 * valid for 15 minutes, so there is time to try again.
 */
export const RENEW_AFTER = 10 * 60_000
/** How long after a failure it is asked for again. */
export const RETRY_AFTER = 5_000
/** The same when the server said no, as it does until someone signs in again. */
export const RETRY_REFUSED_AFTER = 60_000
const CHECK_EVERY = 1_000

/**
 * Asks for a token now, and for a new one before each expires, and goes on
 * trying after a failure. Gives back what ends it.
 *
 * It looks at the clock again and again, because a timer for the whole time
 * stands still while a laptop sleeps. It goes by a token's age and not by
 * `expires_at`, because this clock and the server's can differ.
 */
export function keepToken({
  ask,
  onToken,
  onFailure,
}: {
  ask: () => Promise<string>
  onToken: (token: string) => void
  onFailure: (error: unknown) => void
}): () => void {
  let isOver = false
  let isAsking = false
  let askedAt = 0
  let wait = 0

  const renew = async () => {
    isAsking = true
    askedAt = Date.now()
    try {
      const token = await ask()
      wait = RENEW_AFTER
      if (!isOver) {
        onToken(token)
      }
    } catch (error) {
      wait = isRefusal(error) ? RETRY_REFUSED_AFTER : RETRY_AFTER
      if (!isOver) {
        onFailure(error)
      }
    } finally {
      isAsking = false
    }
  }
  const check = () => {
    const age = Date.now() - askedAt
    // Below zero when the clock was set back.
    if (!isAsking && (age < 0 || age >= wait)) {
      void renew()
    }
  }

  void renew()
  const timer = setInterval(check, CHECK_EVERY)
  return () => {
    isOver = true
    clearInterval(timer)
  }
}
