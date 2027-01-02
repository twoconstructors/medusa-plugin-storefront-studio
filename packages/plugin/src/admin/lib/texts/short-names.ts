import type { Language, Languages } from "../api/languages"

/**
 * Without the country that Medusa has in each name, such as "German (Germany)",
 * where the store has no other language that would then be called the same.
 */
export function withShortNames({ languages, original }: Languages): Languages {
  const all = original ? [original, ...languages] : languages
  const short = ({ name }: Language) => name.replace(/\s*\([^()]*\)$/, "") || name
  const rename = (language: Language): Language => {
    const name = short(language)
    const isOnly = all.every(
      (other) => other.code === language.code || short(other) !== name
    )
    return isOnly ? { ...language, name } : language
  }
  return {
    languages: languages.map(rename),
    original: original && rename(original),
  }
}
