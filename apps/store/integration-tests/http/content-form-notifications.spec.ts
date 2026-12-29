/** The email about a message from a contact form. */
import { inspect } from "node:util"
import { medusaIntegrationTestRunner } from "@medusajs/test-utils"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  FormEvents,
  storefrontStudioDeleteFormMessageWorkflow,
  storefrontStudioSubmitFormWorkflow,
} from "medusa-plugin-storefront-studio/workflows"

jest.setTimeout(120 * 1000)

const TO = "shop@example.com"
/** Something that only the visitor's texts have. */
const PRIVATE = /ilze|cushion/i

medusaIntegrationTestRunner({
  testSuite: ({ dbConnection, getContainer }) => {
    /** What the email provider was given. */
    let sent: Record<string, any>[]
    let logged: string[]

    const submit = async (): Promise<string> => {
      const { result } = await storefrontStudioSubmitFormWorkflow(
        getContainer()
      ).run({
        input: {
          place: {
            entry_id: "sfentry_contact",
            entry_type: "page",
            entry_title: "Contact us",
            block_id: "sfcontact_1",
            locale: "de-DE",
            sales_channel_id: "sc_web",
          },
          fields: {
            name: "Ilze",
            email: "ilze@example.com",
            message: "Is the cushion <b>blue</b>?",
          },
        },
      })
      return result.id
    }
    const notifications = async () =>
      (await dbConnection.raw("select * from notification")).rows
    const messageIds = async () =>
      (
        await dbConnection.raw(
          "select id from storefront_studio_form_submission"
        )
      ).rows.map(({ id }) => id)

    const until = async (isDone: () => boolean) => {
      for (let tries = 0; !isDone() && tries < 100; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 20))
      }
      expect(isDone()).toBe(true)
    }
    const setOption = (option: { to: string; template: string } | null) =>
      jest
        .spyOn(
          getContainer().resolve<any>("storefrontStudio"),
          "getFormNotifications"
        )
        .mockResolvedValue(option)
    /** Gives Medusa an email provider. All around it is Medusa's own. */
    const addProvider = (send: (notification: any) => Promise<object>) => {
      const providers = (
        getContainer().resolve(Modules.NOTIFICATION) as any
      ).notificationProviderService_
      jest
        .spyOn(providers, "getProviderForChannels")
        .mockResolvedValue([
          { id: "local", channels: ["email"], is_enabled: true },
        ])
      jest
        .spyOn(providers, "send")
        .mockImplementation(async (_provider, data) => await send(data))
    }

    beforeEach(() => {
      sent = []
      logged = []
      const logger = getContainer().resolve(ContainerRegistrationKeys.LOGGER)
      for (const level of ["debug", "info", "warn", "error"] as const) {
        jest.spyOn(logger, level).mockImplementation((...parts: unknown[]) => {
          // Medusa logs errors as objects.
          logged.push(parts.map((part) => inspect(part)).join(" "))
        })
      }
      setOption({ to: TO, template: "d-123" })
    })
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it("has the message, of which Medusa keeps only ids", async () => {
      addProvider(async (notification) => {
        sent.push(structuredClone(notification))
        return {}
      })
      const id = await submit()
      await until(() => sent.length > 0)

      expect(sent).toMatchObject([
        {
          to: TO,
          channel: "email",
          template: "d-123",
          content: {
            subject: "New message: Contact us",
            text: expect.stringContaining("Is the cushion <b>blue</b>?"),
            html: expect.stringContaining(
              "Is the cushion &lt;b&gt;blue&lt;/b&gt;?"
            ),
          },
        },
      ])
      let rows = await notifications()
      for (let tries = 0; rows[0].status !== "success" && tries < 50; tries++) {
        await new Promise((resolve) => setTimeout(resolve, 20))
        rows = await notifications()
      }
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        to: TO,
        status: "success",
        resource_type: "form_message",
        resource_id: id,
        data: {
          form_message_id: id,
          entry_id: "sfentry_contact",
          entry_title: "Contact us",
          locale: "de-DE",
          sales_channel_id: "sc_web",
        },
      })
      expect(JSON.stringify(rows)).not.toMatch(PRIVATE)
      expect(logged.join("\n")).not.toMatch(PRIVATE)

      // The same event again, as a queue can send it.
      const deliver = async () =>
        await getContainer()
          .resolve(Modules.EVENT_BUS)
          .emit({ name: FormEvents.SUBMITTED, data: { id } })
      await deliver()
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(sent).toHaveLength(1)

      // And after the message was deleted.
      await storefrontStudioDeleteFormMessageWorkflow(getContainer()).run({
        input: { id },
      })
      await dbConnection.raw("delete from notification")
      await deliver()
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(sent).toHaveLength(1)
    })

    it("is not sent without the option", async () => {
      setOption(null)
      addProvider(async (notification) => {
        sent.push(notification)
        return {}
      })
      const id = await submit()
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(sent).toEqual([])
      expect(await notifications()).toEqual([])
      expect(await messageIds()).toEqual([id])
    })

    it("is only missing in a store without an email provider", async () => {
      const id = await submit()
      await until(() => logged.some((line) => line.includes(id)))
      expect(logged.join("\n")).toContain(
        "Could not find a notification provider for channel: email"
      )
      expect(logged.join("\n")).not.toMatch(PRIVATE)
      expect(await messageIds()).toEqual([id])
    })

    it.each([
      ["The sender is not verified", "The sender is not verified"],
      ["Refused: ilze@example.com", "an error that is not shown"],
    ])("that fails with '%s' is logged", async (reason, expected) => {
      addProvider(async () => {
        throw new Error(reason)
      })
      const id = await submit()
      await until(() => logged.some((line) => line.includes(id)))
      expect(logged.join("\n")).toContain(expected)
      expect(logged.join("\n")).not.toMatch(PRIVATE)
      expect(await messageIds()).toEqual([id])
      expect(JSON.stringify(await notifications())).not.toMatch(PRIVATE)
    })
  },
})
