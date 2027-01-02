import { nameOf } from "../lib/languages"
import { versionFor, type Version } from "../lib/versions"

type Props = {
  /** The languages that the page is in. */
  versions: Version[]
  /** The one that it is shown in, or `""` for the original. */
  locale: string
}

/** The page in each of its languages. Nothing for a page that is only in one. */
export const LanguageSwitcher = ({ versions, locale }: Props) =>
  versions.length > 1 && (
    <nav className="languages" aria-label="Languages">
      <ul>
        {versions.map((version) => (
          <li key={version.locale}>
            <a
              href={version.path}
              hrefLang={version.code ?? undefined}
              lang={version.code ?? undefined}
              aria-current={version === versionFor(versions, locale) ? "true" : undefined}
            >
              {nameOf(version.code)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
