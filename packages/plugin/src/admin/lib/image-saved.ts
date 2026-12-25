import { createContext } from "react"

/**
 * Tells an editor that the alt text of an image was saved. That is no change of
 * its draft, so nothing else would refresh the preview.
 */
export const ImageSavedContext = createContext<() => void>(() => {})
