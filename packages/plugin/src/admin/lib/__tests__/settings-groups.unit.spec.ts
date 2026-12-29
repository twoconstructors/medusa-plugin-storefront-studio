import { settingsType } from "../../../definitions/content-types/settings"
import { SETTINGS_GROUPS } from "../settings-groups"

it("has every field of the site settings in one group", () => {
  expect(SETTINGS_GROUPS.flatMap(({ fields }) => [...fields])).toEqual(
    Object.keys(settingsType.fields)
  )
})
