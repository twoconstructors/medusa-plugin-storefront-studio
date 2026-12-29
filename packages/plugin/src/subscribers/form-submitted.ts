import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import { formMessageEmail } from "../emails/form-message"
import {
  STOREFRONT_STUDIO_MODULE,
  type StorefrontStudioService,
} from "../modules/storefront-studio"
import type { FormMessage } from "../modules/storefront-studio/form-messages"
import { FormEvents } from "../workflows/events"

/**
 * Sends the message by email to the address of the option `formNotifications`. The
 * message is stored already, so a failure here is only logged.
 */
export default async function notifyOfFormMessage({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  const service = container.resolve<StorefrontStudioService>(
    STOREFRONT_STUDIO_MODULE
  )
  const option = await service.getFormNotifications()
  if (!option) {
    return
  }
  // It can be deleted by now.
  const message = await service.findFormMessage(data.id)
  if (!message) {
    return
  }
  try {
    await container.resolve(Modules.NOTIFICATION).createNotifications({
      to: option.to,
      channel: "email",
      template: option.template,
      // Medusa sends the content and does not store it. It stores all the rest,
      // where nobody deletes it, so nothing that the visitor wrote may be there.
      content: formMessageEmail(message),
      data: {
        form_message_id: message.id,
        entry_id: message.entry_id,
        entry_title: message.entry_title,
        locale: message.locale,
        sales_channel_id: message.sales_channel_id,
      },
      trigger_type: FormEvents.SUBMITTED,
      resource_type: "form_message",
      resource_id: message.id,
      // An event can arrive twice.
      idempotency_key: `storefront-studio-form-message-${message.id}`,
    })
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(
        `The form message "${message.id}" is stored, but no email could be sent about it: ${reasonOf(error, message)}`
      )
  }
}

/** An email provider can repeat what it was given, and that must not be logged. */
function reasonOf(error: unknown, message: FormMessage): string {
  const reason = error instanceof Error ? error.message : ""
  const isPrivate = [message.name, message.email, message.message].some((text) =>
    reason.includes(text)
  )
  return reason === "" || isPrivate
    ? "the email provider refused it, with an error that is not shown because it can have the message in it."
    : reason
}

export const config: SubscriberConfig = {
  event: FormEvents.SUBMITTED,
  context: { subscriberId: "storefront-studio-form-submitted" },
}
