import { Input } from "@medusajs/ui"
import { useState } from "react"
import { misfitOfKind } from "../lib/misfits"
import type { ControlProps } from "./form-field"

/**
 * A day, chosen or typed. While the year 2027 is typed, a browser gives the years
 * 2, 20 and 202, which stay here until the field is left: the draft has no use for
 * them, and the server would refuse each.
 */
export const DateField = ({
  value,
  onChange,
  ...control
}: ControlProps & {
  value: string
  onChange: (value: string, isTyped: boolean) => void
}) => {
  const [typed, setTyped] = useState<string>()
  return (
    <Input
      {...control}
      type="date"
      className="sfs-input"
      autoComplete="off"
      // Without it, a browser takes years with six digits.
      max="9999-12-31"
      value={typed ?? value}
      onChange={({ target: { value: day } }) => {
        const isWhole = misfitOfKind("date", day) === undefined
        setTyped(isWhole ? undefined : day)
        if (isWhole) {
          onChange(day, true)
        }
      }}
      onBlur={() => {
        if (typed !== undefined) {
          setTyped(undefined)
          onChange(typed, true)
        }
      }}
    />
  )
}
