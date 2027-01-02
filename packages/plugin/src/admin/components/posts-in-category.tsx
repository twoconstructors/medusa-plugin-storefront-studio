import { Newspaper } from "@medusajs/icons"
import { Button } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { Link } from "react-router-dom"
import { usePostCategories } from "../lib/api/post-categories"
import { postsOf } from "../lib/sections"
import { InfoCard } from "./info-card"

/** How many posts are in a category, and the way to them. */
export const PostsInCategory = ({ id }: { id: string }) => {
  const { t } = useTranslation()
  const { data } = usePostCategories()
  const count = data?.find((category) => category.id === id)?.postCount
  if (count === undefined) {
    return null
  }
  const text = (key: string) => t(`storefrontStudio.editor.postCategory.${key}`)
  return (
    <InfoCard
      icon={<Newspaper />}
      title={
        count === 0
          ? text("none")
          : t("storefrontStudio.categories.count", { count })
      }
      text={text("choose")}
      action={
        count > 0 && (
          <Button asChild size="small" variant="secondary">
            <Link to={postsOf(id)}>{text("show")}</Link>
          </Button>
        )
      }
    />
  )
}
