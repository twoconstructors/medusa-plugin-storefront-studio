/**
 * The path of the screen that an editor has just led back to. That screen is loaded
 * anew, so nothing that it had before the editor is left to give the focus to.
 */
let awaited: string | undefined

export const returnFocusTo = (path: string): void => {
  awaited = path
}

/** Whether the focus is to go to the screen at the path. It says so only once. */
export function takeReturnedFocus(path: string): boolean {
  const isAwaited = awaited === path
  if (isAwaited) {
    awaited = undefined
  }
  return isAwaited
}
