/**
 * Gives back a function that says whether something may happen once more. It may
 * `most` times within any `period`, in milliseconds.
 */
export function createLimit(most: number, period: number): () => boolean {
  let times: number[] = []
  return () => {
    const now = Date.now()
    times = times.filter((time) => Math.abs(now - time) < period)
    if (times.length >= most) {
      return false
    }
    times.push(now)
    return true
  }
}
