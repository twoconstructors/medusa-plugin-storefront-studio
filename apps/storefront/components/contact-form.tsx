"use client"

import type { ContactFormFields } from "medusa-storefront-studio-react"
import {
  useActionState,
  useEffect,
  useId,
  useRef,
  type CSSProperties,
} from "react"
import {
  sendMessage,
  type FormPlace,
  type SendResult,
} from "../lib/contact-form"

type FieldName = "name" | "email" | "message"

/** The longest texts that Medusa takes. */
const FIELDS = [
  { name: "name", label: "Name", autoComplete: "name", maxLength: 200 },
  { name: "email", label: "Email", autoComplete: "email", maxLength: 254 },
  { name: "message", label: "Message", maxLength: 5000 },
] as const

// A storefront in several languages has these texts and labels in each.
const REQUIRED = {
  name: "Enter your name.",
  email: "Enter your email address.",
  message: "Enter a message.",
}
const PROBLEMS: Record<string, string> = {
  invalid_email: "Enter an email address, such as name@example.com.",
  too_long: "This is too long.",
}

type State =
  | { status: "new" }
  | (SendResult & { values: Record<string, string> })

type Props = {
  fields: ContactFormFields
  place: FormPlace
  /** The editor's frame sends no forms, and Medusa takes none for a draft. */
  isPreview: boolean
}

/**
 * For the trap. Here and not in the stylesheet, because a visitor who sees it and
 * fills it in loses the message. Not `display: none`, which some bots look for.
 */
const OUT_OF_SIGHT: CSSProperties = {
  position: "absolute",
  left: "-100vw",
  width: 1,
  height: 1,
  margin: 0,
  overflow: "hidden",
}

export function ContactForm({ fields, place, isPreview }: Props) {
  const { heading, intro, success_message } = fields
  const id = useId()
  const [state, send, isSending] = useActionState(
    async (_previous: State, form: FormData): Promise<State> => {
      const values = Object.fromEntries(
        ["name", "email", "message", "website"].map((name) => [
          name,
          String(form.get(name) ?? ""),
        ])
      )
      // It also fails when this storefront cannot be reached.
      const result = await sendMessage(place, values).catch(
        (): SendResult => ({ status: "failed" })
      )
      return { ...result, values }
    },
    { status: "new" }
  )
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    // To what the visitor has to know next, which a screen reader then says.
    section.current
      ?.querySelector<HTMLElement>("[aria-invalid=true], [data-result]")
      ?.focus()
  }, [state])

  const values: Record<string, string> =
    state.status === "new" ? {} : state.values
  const problemOf = (name: FieldName): string | undefined => {
    const error =
      state.status === "refused"
        ? state.errors.find(({ path }) => path === name)
        : undefined
    return (
      error &&
      (error.code === "required"
        ? REQUIRED[name]
        : (PROBLEMS[error.code] ?? "This cannot be sent as it is."))
    )
  }

  return (
    <section className="contact-form" ref={section}>
      <h2>{heading}</h2>
      {state.status === "sent" ? (
        <p tabIndex={-1} data-result>
          {success_message}
        </p>
      ) : (
        <>
          {intro && <p>{intro}</p>}
          {/* Medusa checks the fields, so that every problem is shown in one way. */}
          <form action={send} noValidate>
            {FIELDS.map(({ name, label, ...attributes }) => {
              const problem = problemOf(name)
              const shared = {
                ...attributes,
                id: `${id}-${name}`,
                name,
                required: true,
                // What is typed now would be gone after the answer.
                readOnly: isSending,
                defaultValue: values[name],
                "aria-invalid": problem !== undefined,
                "aria-describedby": problem && `${id}-${name}-problem`,
              }
              return (
                <div key={name}>
                  <label htmlFor={shared.id}>{label}</label>
                  {name === "message" ? (
                    <textarea {...shared} rows={6} />
                  ) : (
                    <input
                      {...shared}
                      type={name === "email" ? "email" : "text"}
                    />
                  )}
                  {problem && (
                    <p id={shared["aria-describedby"]} className="problem">
                      {problem}
                    </p>
                  )}
                </div>
              )
            })}
            {/* A trap for bots, which fill in every field. */}
            <div style={OUT_OF_SIGHT} aria-hidden="true">
              <label htmlFor={`${id}-website`}>Leave this empty</label>
              <input
                id={`${id}-website`}
                name="website"
                tabIndex={-1}
                autoComplete="off"
              />
            </div>
            {state.status === "failed" && (
              <p className="problem" tabIndex={-1} data-result>
                Your message could not be sent. Please try again.
              </p>
            )}
            {state.status === "too_many" && (
              <p className="problem" tabIndex={-1} data-result>
                This form has received too many messages. Please try again later.
              </p>
            )}
            <button className="button" disabled={isSending || isPreview}>
              {isSending ? "Sending…" : "Send"}
            </button>
            {isPreview && <p>Visitors can send this once it is published.</p>}
          </form>
        </>
      )}
    </section>
  )
}
