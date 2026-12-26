import { MedusaService } from "@medusajs/framework/utils"
import { Team } from "./models/team"
import { TeamMember } from "./models/team-member"
import { Testimonial } from "./models/testimonial"

/** The tables of the store's own blocks, which the plugin reads and writes. */
export default class BlocksService extends MedusaService({
  Team,
  TeamMember,
  Testimonial,
}) {}
