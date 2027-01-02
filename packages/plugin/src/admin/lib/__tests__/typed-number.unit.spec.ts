import { typedNumber } from "../typed-number"

describe("typedNumber", () => {
  it.each([
    ["5", 5],
    [" 12 ", 12],
    ["-5", -5],
  ])("takes %j as a number", (text, number) => {
    expect(typedNumber(text)).toBe(number)
  })

  it.each(["", "-", "--5", "- 5", "5-", "1.5", "-1.5", "five", "9".repeat(16)])(
    "leaves %j as it was typed",
    (text) => {
      expect(typedNumber(text)).toBe(text)
    }
  )
})
