import { zodResolver } from "@hookform/resolvers/zod"
import { Form } from "@medusajs/dashboard/components"
import { Input } from "@medusajs/ui"
import { useForm } from "react-hook-form"
import { useTranslation } from "react-i18next"
import { z } from "zod"
import { touched } from "../lib/api/query-keys"
import { asShown } from "../lib/texts/use-page-title"
import { ConfirmDialog, type DialogProps } from "./confirm-dialog"

const Name = z.object({
  name: z
    .string()
    .trim()
    .refine((name) => asShown(name) !== ""),
})

/** Changes the name of a menu, which is a part of its draft. */
export const RenameMenuDialog = ({
  title,
  onRename,
  ...props
}: DialogProps & { title: string; onRename: (title: string) => void }) => {
  const { t } = useTranslation()
  const text = (key: string) => t(`storefrontStudio.menus.editor.rename.${key}`)
  const form = useForm({
    defaultValues: { name: title },
    resolver: zodResolver(Name),
  })
  return (
    <Form {...form}>
      <ConfirmDialog
        {...props}
        title={text("title")}
        description={text("text")}
        action={text("confirm")}
        touches={touched.nothing}
        isReady={form.formState.isValid}
        change={form.handleSubmit(({ name }) => onRename(name))}
        onDone={() => {}}
      >
        <Form.Field
          control={form.control}
          name="name"
          render={({ field }) => (
            <Form.Item>
              <Form.Label>{text("name")}</Form.Label>
              <Form.Control>
                <Input {...field} autoFocus autoComplete="off" />
              </Form.Control>
            </Form.Item>
          )}
        />
      </ConfirmDialog>
    </Form>
  )
}
