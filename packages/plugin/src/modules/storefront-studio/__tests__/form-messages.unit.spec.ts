/// <reference types="jest" />
import type { InvalidFormError } from "../errors"
import { parseFormFields } from "../form-messages"

const filled = {
  name: "Ilze",
  email: "ilze@example.com",
  message: "Do you have it in blue?",
}

/** The path and the code of each problem. */
const problems = (input: unknown): string[] => {
  try {
    parseFormFields(input)
  } catch (error) {
    return (error as InvalidFormError).errors.map(
      ({ path, code }) => `${path} ${code}`
    )
  }
  return []
}

describe("parseFormFields", () => {
  it("takes what is filled in, without the spaces around it", () => {
    expect(
      parseFormFields({
        name: "  Ilze \n Kalniņa ",
        email: " ilze@example.com\n",
        message: "\n One\n\nTwo  \n",
      })
    ).toEqual({
      name: "Ilze Kalniņa",
      email: "ilze@example.com",
      message: "One\n\nTwo",
    })
  })

  it.each([undefined, null, "text", [], {}])(
    "asks for every field when it gets %j",
    (input) => {
      expect(problems(input)).toEqual([
        "name required",
        "email required",
        "message required",
      ])
    }
  )

  it("names all that is wrong at once", () => {
    expect(
      problems({ name: " ", email: "ilze", message: 1, phone: "1" })
    ).toEqual([
      "phone unknown_field",
      "name required",
      "email invalid_email",
      "message invalid_type",
    ])
  })

  it("takes the longest texts, and nothing longer", () => {
    const email = (length: number) =>
      `${"a".repeat(length - "@example.com".length)}@example.com`
    const longest = {
      name: "n".repeat(200),
      email: email(254),
      message: "m".repeat(5000),
    }
    expect(parseFormFields(longest)).toEqual(longest)
    expect(
      problems({
        name: "n".repeat(201),
        email: email(255),
        message: "m".repeat(5001),
      })
    ).toEqual(["name too_long", "email too_long", "message too_long"])
  })

  it("counts a line break as a browser does, however it was sent", () => {
    const message = `${"m\r\n".repeat(2499)}mm`
    expect(parseFormFields({ ...filled, message }).message).toBe(
      message.replaceAll("\r\n", "\n")
    )
  })

  it("names only some of the fields that it does not have", () => {
    const others = Object.fromEntries(
      Array.from({ length: 1000 }, (_, index) => [
        `${index}`.padStart(200, "x"),
        1,
      ])
    )
    const found = problems({ ...filled, ...others })
    expect(found).toHaveLength(10)
    expect(found[0]).toBe(`${"x".repeat(100)} unknown_field`)
  })

  it("refuses what PostgreSQL cannot store", () => {
    expect(problems({ ...filled, message: "a\0b" })).toEqual([
      "message invalid_text",
    ])
  })

  it.each([
    "ilze.kalnina+shop@mail.example.com",
    "o'brien@example.com",
    "jānis@piemērs.lv",
  ])("takes the address %s", (email) => {
    expect(problems({ ...filled, email })).toEqual([])
  })

  it.each([
    "ilze@example",
    "ilze@.com",
    "ilze@example.",
    "ilze@example..com",
    "@example.com",
    "ilze@one@example.com",
    "ilze @example.com",
    "Ilze <ilze@example.com>",
    "ilze@example.com, jonas@example.com",
    "ilze@example.com\nBcc: jonas@example.com",
  ])("refuses the address %j", (email) => {
    expect(problems({ ...filled, email })).toEqual(["email invalid_email"])
  })
})
