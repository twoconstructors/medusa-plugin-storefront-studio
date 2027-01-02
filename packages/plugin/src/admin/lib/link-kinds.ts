import {
  DocumentText,
  ArrowUpRightOnBox,
  CubeSolid,
  Folder,
  FolderOpen,
  Minus,
  Newspaper,
  SquaresPlus,
  Tag,
} from "@medusajs/icons"
import { createElement, type ComponentType } from "react"
import { useTranslation } from "react-i18next"
import type { TargetKind } from "../../definitions/links"
import { useDefinitionTexts } from "./texts/definitions"
import { useDefinitions } from "./api/entries"

const ICONS: Record<string, ComponentType> = {
  page: DocumentText,
  post: Newspaper,
  post_category: FolderOpen,
  product: CubeSolid,
  collection: Tag,
  category: Folder,
}

/** What a link can lead to in any store. A content type that the store adds is one more. */
export const OWN_KINDS: TargetKind[] = Object.keys(ICONS)

export const iconOf = (kind: TargetKind): ComponentType =>
  ICONS[kind] ?? SquaresPlus

/** The same, drawn. */
export const KindIcon = ({ kind }: { kind: TargetKind }) =>
  createElement(iconOf(kind))

/** The same for all that an item of a menu can be. */
export const linkIconOf = (kind: string): ComponentType =>
  kind === "address"
    ? ArrowUpRightOnBox
    : kind === "heading"
      ? Minus
      : iconOf(kind)

/** Where our texts about the kind are. They know no type of the store. */
export const kindKey = (kind: TargetKind): string =>
  OWN_KINDS.includes(kind) ? kind : "entry"

/** What a link can lead to, and what to call it. */
export function useLinkKinds() {
  const { t } = useTranslation()
  const { data } = useDefinitions()
  const { labelOf } = useDefinitionTexts("content_types")
  const types = (data?.content_types ?? []).filter(
    ({ plural }) => plural != null
  )
  return {
    kinds: [...OWN_KINDS, ...types.map(({ type }) => type)],
    /** Such as "Page" or "Shop location", also of an address and of a heading. */
    nameOf: (kind: string): string => {
      const type = types.find(({ type }) => type === kind)
      return type
        ? labelOf(type)
        : t(
            `storefrontStudio.editor.linkTarget.kinds.${
              kind === "address" || kind === "heading" ? kind : kindKey(kind)
            }`
          )
    },
  }
}
