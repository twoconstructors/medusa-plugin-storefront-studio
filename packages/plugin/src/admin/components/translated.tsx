import { useTranslation } from "react-i18next"

/** For a text outside a component, such as a route's breadcrumb. */
export const Translated = ({ text }: { text: string }) => {
  const { t } = useTranslation()
  return <>{t(text)}</>
}
