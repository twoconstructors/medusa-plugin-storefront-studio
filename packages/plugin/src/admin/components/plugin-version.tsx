import { ArrowUpRightOnBox } from "@medusajs/icons"
import { Badge, Button, Container } from "@medusajs/ui"
import { useId } from "react"
import { useTranslation } from "react-i18next"
import { useCheckedAt } from "../lib/texts/use-edited-at"
import { usePluginVersion } from "../lib/api/use-plugin-version"

const CHANGELOG =
  "https://github.com/twoconstructors/medusa-plugin-storefront-studio/blob/main/CHANGELOG.md"

/**
 * Below the site settings: which version of the plugin there is, and whether there is a
 * newer one. It is no part of the settings, so nothing is shown while it is not known.
 */
export const PluginVersion = () => {
  const { t } = useTranslation()
  const id = useId()
  const checkedAt = useCheckedAt()
  const { data } = usePluginVersion()
  if (!data) {
    return null
  }
  const { version, newer_version: newer, checked_at: checked } = data
  const isNewer = newer !== null
  return (
    <Container className="sfs-plugin-version p-0">
      <section aria-labelledby={id} className="sfs-settings-group">
        <div>
          <h2 id={id} className="sfs-settings-group-title">
            {t("storefrontStudio.version.title")}
          </h2>
          <p className="text-ui-fg-muted">{t("storefrontStudio.version.text")}</p>
        </div>
        <div className="sfs-plugin-version-row">
          <div>
            <div className="sfs-plugin-version-number">
              <span className="txt-compact-small-plus">
                {t("storefrontStudio.version.installed", { version })}
              </span>
              {checked !== null && (
                <Badge size="2xsmall" color={isNewer ? "blue" : "grey"}>
                  {isNewer
                    ? t("storefrontStudio.version.newer", { version: newer })
                    : t("storefrontStudio.version.current")}
                </Badge>
              )}
            </div>
            {checked !== null && (
              <p className="text-ui-fg-muted">
                {isNewer
                  ? t("storefrontStudio.version.install")
                  : checkedAt(new Date(checked))}
              </p>
            )}
          </div>
          <Button asChild size="small" variant="secondary">
            <a href={CHANGELOG} target="_blank" rel="noreferrer">
              <ArrowUpRightOnBox aria-hidden />
              {t(`storefrontStudio.version.${isNewer ? "whatsNew" : "changelog"}`)}
            </a>
          </Button>
        </div>
      </section>
    </Container>
  )
}
