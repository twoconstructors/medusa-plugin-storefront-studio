import { Alert, Text } from "@medusajs/ui"
import type { Ref } from "react"
import { useTranslation } from "react-i18next"
import type { DefinitionDescription } from "../../definitions"
import { useDefinitionTexts } from "../lib/definitions"
import type { Place, Problem } from "../lib/problems"
import { useBlockName } from "../lib/use-block-name"
import { useContentErrorText } from "../lib/use-error-text"

/** Why the page was not published, all of it at once, with links to the fields. */
export const ProblemList = ({
  problems,
  blockTypes,
  inert,
  onGoTo,
  ref,
}: {
  problems: Problem[]
  blockTypes: DefinitionDescription[]
  inert: boolean
  onGoTo: (place: Place) => void
  /** To give it the focus. */
  ref: Ref<HTMLDivElement>
}) => {
  const { t } = useTranslation()
  const errorText = useContentErrorText()
  const nameOf = useProblemName(blockTypes)

  return (
    <Alert
      ref={ref}
      // Not an alert, which would be read again as a whole with each correction.
      role="region"
      aria-labelledby="sfs-problems"
      tabIndex={-1}
      inert={inert}
      variant="error"
      className="sfs-problems outline-hidden"
    >
      <div className="flex flex-col gap-y-2">
        <Text
          as="p"
          id="sfs-problems"
          size="small"
          leading="compact"
          weight="plus"
        >
          {t("storefrontStudio.editor.problems.title", {
            count: problems.length,
          })}
        </Text>
        <ul className="flex flex-col gap-y-2">
          {problems.map((problem, index) => {
            const { error, place, hidden } = problem
            const name = nameOf(problem)
            return (
              <li key={index}>
                {place ? (
                  <button
                    type="button"
                    className="rounded-md text-left text-ui-fg-interactive outline-hidden hover:text-ui-fg-interactive-hover focus-visible:shadow-borders-focus"
                    onClick={() => onGoTo(place)}
                  >
                    {name}
                  </button>
                ) : (
                  name && <span className="text-ui-fg-base">{name}</span>
                )}
                <p>
                  {errorText(error)}
                  {hidden?.locale !== undefined &&
                    error.code !== "changed_in_medusa" &&
                    ` ${t("storefrontStudio.editor.problems.elsewhere")}`}
                </p>
              </li>
            )
          })}
        </ul>
      </div>
    </Alert>
  )
}

/** The field's label, with its block and its language if it has them. */
function useProblemName(blockTypes: DefinitionDescription[]) {
  const { t } = useTranslation()
  const ofEntry = useDefinitionTexts("content_types")
  const ofBlock = useDefinitionTexts("block_types")
  const blockName = useBlockName(blockTypes)
  const ownLabels: Record<string, string> = {
    title: t("storefrontStudio.editor.titleField"),
    slug: t("storefrontStudio.editor.address"),
    sales_channel_ids: t("storefrontStudio.editor.channels.title"),
  }

  return ({ place, hidden }: Problem): string => {
    const { block, definition, field } = place ?? hidden ?? {}
    const label =
      definition && field
        ? (block ? ofBlock : ofEntry).fieldLabelOf(definition.type, field)
        : ownLabels[place?.path ?? hidden?.name ?? ""]
    const name = [block && blockName(block).name, label]
      .filter(Boolean)
      .join(" – ")
    return hidden?.locale === undefined ? name : `${name} (${hidden.locale})`
  }
}
