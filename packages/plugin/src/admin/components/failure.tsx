import { Alert } from "@medusajs/ui"
import { useEffect, useRef, type ReactNode } from "react"

/**
 * What went wrong, inside a dialog that stays open. It takes the focus, because
 * the button that was used cannot keep it while the request runs.
 */
export const Failure = ({ children }: { children: ReactNode }) => {
  const alert = useRef<HTMLDivElement>(null)
  useEffect(() => alert.current?.focus(), [])

  return (
    <Alert
      ref={alert}
      role="alert"
      tabIndex={-1}
      variant="error"
      className="outline-hidden"
    >
      {children}
    </Alert>
  )
}
