import styles from "./storefront.css?inline"

/**
 * Our stylesheet, for each screen that begins one of ours. React puts it into the page
 * once, however many ask for it.
 */
export const StudioStyles = () => (
  <style href="storefront-studio" precedence="default">
    {styles}
  </style>
)
