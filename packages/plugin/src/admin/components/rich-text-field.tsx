import { Link, ListBullet } from "@medusajs/icons";
import { Button, IconButton, Input, Popover, Tooltip } from "@medusajs/ui";
import {
  EditorContent,
  useEditor,
  useEditorState,
  type ChainedCommands,
  type Editor,
} from "@tiptap/react";
import {
  use,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { parseLink } from "../../definitions/links";
import { ReadOnlyContext } from "../lib/read-only";
import {
  richTextExtensions,
  toDocument,
  toValue,
  withoutTables,
} from "../lib/draft/rich-text";
import { FormField } from "./form-field";
import { toText } from "../lib/draft/to-text";

/** A text with formatting, and above it the buttons for that. */
export const RichTextField = ({
  id,
  label,
  value,
  onChange,
  "aria-invalid": isInvalid,
  "aria-describedby": describedBy,
}: {
  id: string;
  label: string;
  /** As it is stored: Tiptap's JSON, or `""`. */
  value: string;
  /** A change from the toolbar or of only the formatting is not typed. */
  onChange: (value: string, isTyped: boolean) => void;
  "aria-invalid"?: true;
  "aria-describedby"?: string;
}) => {
  const toolbar = useRef<HTMLDivElement>(null);
  /** What the editor has. It is ahead of `value` for a moment. */
  const shown = useRef(value);

  const isReadOnly = use(ReadOnlyContext);
  // The same objects as long as nothing in them changes. Tiptap compares them on each
  // render and else draws the text again, which puts the cursor back to where it was
  // while somebody selects or types.
  const [content] = useState(() => toDocument(value));
  const editorProps = useMemo(
    () => ({
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        ...(isReadOnly && { "aria-readonly": "true" }),
        ...(isInvalid && { "aria-invalid": "true" }),
        ...(describedBy && { "aria-describedby": describedBy }),
      },
      transformPastedHTML: withoutTables,
      handleKeyDown: (
        _view: unknown,
        { key, altKey }: globalThis.KeyboardEvent,
      ) => {
        // In a list, Shift+Tab moves the item, so it does not lead back there.
        if (key !== "F10" || !altKey) {
          return false;
        }
        toolbar.current
          ?.querySelector<HTMLElement>('button[tabindex="0"]')
          ?.focus();
        return true;
      },
    }),
    [id, label, isReadOnly, isInvalid, describedBy],
  );

  const editor = useEditor({
    editable: !isReadOnly,
    extensions: richTextExtensions,
    content,
    editorProps,
    onUpdate: ({ editor, transaction }) => {
      const changed = toValue(editor);
      // An empty heading is still an empty text, for example.
      if (changed !== shown.current) {
        shown.current = changed;
        onChange(
          changed,
          !transaction.getMeta(BY_TOOLBAR) &&
            // The keys for bold, for example, leave the text as it is.
            textIn(transaction.before) !== textIn(editor.state.doc),
        );
      }
    },
  });

  useEffect(() => {
    if (editor.isEditable === isReadOnly) {
      editor.setEditable(!isReadOnly, false);
    }
  }, [editor, isReadOnly]);
  useEffect(() => {
    if (value !== shown.current) {
      shown.current = value;
      const { content: before } = editor.state.doc;
      editor.commands.setContent(toDocument(value), { emitUpdate: false });
      // Behind what is different, for whoever undoes something and types on.
      const end = before.findDiffEnd(editor.state.doc.content);
      if (end) {
        editor.commands.setTextSelection(end.b);
      }
    }
  }, [editor, value]);

  return (
    <div className="sfs-rich-text" data-invalid={isInvalid}>
      <Toolbar editor={editor} label={label} ref={toolbar} />
      <EditorContent
        editor={editor}
        className="txt-compact-small text-ui-fg-base"
      />
    </div>
  );
};

/** Marks what a button of the toolbar or the form of a link does. */
const BY_TOOLBAR = "sfsToolbar";

const fromToolbar = (editor: Editor) =>
  editor.chain().focus().setMeta(BY_TOOLBAR, true);

/** Without the formatting. */
const textIn = (doc: Editor["state"]["doc"]): string =>
  doc.textBetween(0, doc.content.size, "\n", "\n");

type Format = {
  /** Of its text, below `storefrontStudio.editor.richText`. */
  name: string;
  icon: ReactNode;
  /** Missing for what is put in and is not on or off. */
  isActive?: (editor: Editor) => boolean;
  apply: (chain: ChainedCommands) => ChainedCommands;
};

/** The link comes after them. */
const FORMATS: Format[] = [
  {
    name: "heading",
    icon: <span className="txt-compact-small-plus">H2</span>,
    isActive: (editor) => editor.isActive("heading", { level: 2 }),
    apply: (chain) => chain.toggleHeading({ level: 2 }),
  },
  {
    name: "subheading",
    icon: <span className="txt-compact-small-plus">H3</span>,
    isActive: (editor) => editor.isActive("heading", { level: 3 }),
    apply: (chain) => chain.toggleHeading({ level: 3 }),
  },
  {
    name: "bold",
    icon: (
      <span className="txt-compact-small-plus" style={{ fontWeight: 700 }}>
        B
      </span>
    ),
    isActive: (editor) => editor.isActive("bold"),
    apply: (chain) => chain.toggleBold(),
  },
  {
    name: "italic",
    icon: (
      <span className="txt-compact-small-plus" style={{ fontStyle: "italic" }}>
        I
      </span>
    ),
    isActive: (editor) => editor.isActive("italic"),
    apply: (chain) => chain.toggleItalic(),
  },
  {
    name: "bulletList",
    icon: <ListBullet />,
    isActive: (editor) => isInList(editor, "bulletList"),
    apply: (chain) => chain.toggleBulletList(),
  },
  {
    name: "orderedList",
    icon: (
      <Drawing path="M6.8 3.3h6.7M6.8 7.5h6.7M6.8 11.7h6.7M1.6 2.3l1.1-.8v3.6M1.5 9.9c.3-.6 1.9-.7 1.9.3 0 .8-1.9 1.5-1.9 2.7h2" />
    ),
    isActive: (editor) => isInList(editor, "orderedList"),
    apply: (chain) => chain.toggleOrderedList(),
  },
  {
    name: "lineBreak",
    icon: <Drawing path="M13 2.5V7a2 2 0 0 1-2 2H2.5M5.5 5.8 2.3 9l3.2 3.2" />,
    apply: (chain) => chain.setHardBreak(),
  },
];

/** Whether the innermost list around the cursor is of the type. */
function isInList(editor: Editor, type: string): boolean {
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const { name } = $from.node(depth).type;
    if (name === "bulletList" || name === "orderedList") {
      return name === type;
    }
  }
  return false;
}

const Toolbar = ({
  editor,
  label,
  ref,
}: {
  editor: Editor;
  label: string;
  ref: ComponentProps<"div">["ref"];
}) => {
  const { t } = useTranslation();
  /** The one button that the Tab key stops at. */
  const [current, setCurrent] = useState("heading");
  const active = useEditorState({
    editor,
    selector: ({ editor }) =>
      FORMATS.filter(({ isActive }) => isActive?.(editor)).map(
        ({ name }) => name,
      ),
  });

  const moveWithKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    const buttons = [...event.currentTarget.querySelectorAll("button")];
    // The form of a link is inside for React, but not in the document.
    const index = buttons.findIndex((button) => button === event.target);
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: -1,
    }[event.key];
    if (index >= 0 && next !== undefined) {
      event.preventDefault();
      buttons.at(next % buttons.length)?.focus();
    }
  };

  const propsOf = (name: string) => ({
    label: t(`storefrontStudio.editor.richText.${name}`),
    tabIndex: name === current ? 0 : -1,
    onFocus: () => setCurrent(name),
  });

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={t("storefrontStudio.editor.richText.toolbar", { label })}
      aria-keyshortcuts="Alt+F10"
      className="sfs-rich-text-toolbar border-b"
      onKeyDown={moveWithKeys}
    >
      {FORMATS.map(({ name, icon, isActive, apply }) => (
        <ToolbarButton
          key={name}
          {...propsOf(name)}
          aria-pressed={isActive && active.includes(name)}
          onClick={() => apply(fromToolbar(editor)).run()}
        >
          {icon}
        </ToolbarButton>
      ))}
      <LinkButton editor={editor} {...propsOf("link")} />
    </div>
  );
};

const ToolbarButton = ({
  label,
  children,
  ...props
}: ComponentProps<typeof IconButton> & { label: string }) => (
  <Tooltip content={label}>
    <IconButton
      {...props}
      type="button"
      size="small"
      variant="transparent"
      aria-label={label}
      // So that the text keeps the focus, and a phone its keyboard.
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </IconButton>
  </Tooltip>
);

/** Opens the address of the link at the cursor, or of a new one. */
const LinkButton = ({
  editor,
  ...props
}: {
  editor: Editor;
  label: string;
  tabIndex: number;
  onFocus: () => void;
}) => {
  const [isOpen, setOpen] = useState(false);
  /** After a change, the text has the focus, and this button must not take it. */
  const isDone = useRef(false);
  const href = useEditorState({
    editor,
    selector: ({ editor }): string => toText(editor.getAttributes("link").href),
  });

  const change = (apply: (chain: ChainedCommands) => ChainedCommands) => {
    apply(fromToolbar(editor)).run();
    isDone.current = true;
    setOpen(false);
  };

  const save = (href: string) => {
    const { doc, selection } = editor.state;
    const { from, to } = selection;
    const isOnText = doc.textBetween(from, to) !== "";
    change((chain) =>
      isOnText || editor.isActive("link")
        ? chain
            .extendMarkRange("link")
            .setLink({ href })
            // The whole link was selected, and typing would replace it.
            .setTextSelection({ from, to })
        : // Nothing is selected, so the link shows its address.
          chain.insertContent({
            type: "text",
            text: href,
            marks: [{ type: "link", attrs: { href } }],
          }),
    );
  };

  const remove = () => {
    const { from, to } = editor.state.selection;
    change((chain) =>
      chain.extendMarkRange("link").unsetLink().setTextSelection({ from, to }),
    );
  };

  return (
    <Popover
      open={isOpen}
      onOpenChange={(isOpen) => {
        isDone.current = false;
        setOpen(isOpen);
      }}
    >
      <Popover.Trigger asChild>
        <ToolbarButton {...props} aria-pressed={href !== ""}>
          <Link />
        </ToolbarButton>
      </Popover.Trigger>
      <Popover.Content
        className="sfs-link-form"
        aria-label={props.label}
        onCloseAutoFocus={(event) => {
          if (isDone.current) {
            event.preventDefault();
          }
        }}
      >
        <LinkForm
          href={href}
          onSave={save}
          onRemove={href === "" ? undefined : remove}
        />
      </Popover.Content>
    </Popover>
  );
};

const LinkForm = ({
  href,
  onSave,
  onRemove,
}: {
  href: string;
  onSave: (href: string) => void;
  /** Missing when there is no link yet. */
  onRemove: (() => void) | undefined;
}) => {
  const { t } = useTranslation();
  const [address, setAddress] = useState(href);
  const [isRefused, setRefused] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const link = parseLink(address);
    if (link === null) {
      setRefused(true);
      input.current?.focus();
    } else {
      onSave(link);
    }
  };

  return (
    <form noValidate className="flex flex-col gap-y-3" onSubmit={submit}>
      <FormField
        label={t("storefrontStudio.editor.richText.address")}
        error={
          isRefused
            ? { path: "", code: "invalid_link", message: "" }
            : undefined
        }
      >
        {(control) => (
          <Input
            {...control}
            ref={input}
            className="sfs-input"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            inputMode="url"
            placeholder={t("storefrontStudio.editor.link")}
            value={address}
            onChange={(event) => {
              setAddress(event.target.value);
              setRefused(false);
            }}
          />
        )}
      </FormField>
      <div className="flex items-center justify-end gap-x-2">
        {onRemove && (
          <Button
            type="button"
            size="small"
            variant="secondary"
            onClick={onRemove}
          >
            {t("storefrontStudio.editor.richText.removeLink")}
          </Button>
        )}
        <Button type="submit" size="small">
          {t("storefrontStudio.editor.richText.saveLink")}
        </Button>
      </div>
    </form>
  );
};

/** An icon that Medusa's set does not have, drawn like the others. */
function Drawing({ path }: { path: string }) {
  return (
    <svg width={15} height={15} viewBox="0 0 15 15" fill="none">
      <path
        d={path}
        stroke="currentColor"
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
