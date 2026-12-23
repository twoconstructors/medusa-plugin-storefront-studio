import { MedusaError } from "@medusajs/framework/utils"
import { createStep } from "@medusajs/framework/workflows-sdk"
import { unknownChannels } from "./unknown-channels"

/** Fails when there is no sales channel with the id. `null` is none to check. */
export const checkChannelStep = createStep(
  "check-channel",
  async (
    { sales_channel_id }: { sales_channel_id: string | null },
    { container }
  ) => {
    const [unknown] = await unknownChannels(
      container,
      sales_channel_id === null ? null : [sales_channel_id]
    )
    if (unknown) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, unknown.message)
    }
  }
)
