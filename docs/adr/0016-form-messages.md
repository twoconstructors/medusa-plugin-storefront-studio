# 0016. Form messages

- Status: accepted
- Date: 2026-12-29
- Supersedes: none

## Context

A contact form is the first thing that visitors write, not editors. What they send is personal data: a name, an email address and a message. It has no draft and no language of its own, arrives at a public route, and must outlive the page that it was sent from. Entries, their versions and their deletion ([0002](0002-entries-drafts-and-versions.md)) do not fit it. The table, the route and the event are expensive to change once stores use them.

## Decision

**The block** is `contact_form`, with `heading` and `success_message`, both required to publish, and an optional `intro`. All three are translatable. The fields of the form itself are fixed: a name, an email address and a message. Their labels belong to the storefront.

**A message is a row of its own** in `storefront_studio_form_submission`, and never part of an entry:

| Column | What it has |
| --- | --- |
| `name`, `email`, `message` | What the visitor wrote, trimmed |
| `entry_id`, `entry_type`, `block_id` | Where it was sent from. They can lead to nothing later |
| `entry_title` | The title then, in the original; for a description, that of its product |
| `locale` | The language that the page was shown in, `null` for the original |
| `sales_channel_id` | The channel, or `null` when it is not known which of several it was |

It has `entry_id` and is still not one of the entry's tables: deleting a page, unpublishing it or taking the block out leaves its messages. An admin deletes one, or the option `keepDays`, for good.

**Sending** is `POST /store/content/forms/:entry_id/:block_id` with `{ name, email, message, website }`. The answer is `{ success: true }`, and never the message or its id. The form has to be one that the visitor can see now: the entry is live, in one of the request's channels, with its product visible, and the block is shown in the language. Anything else gets the usual `404` ([0005](0005-the-content-api.md)), so a draft in the preview cannot be sent. A homepage that is off in the language is shown in the original, and so is its form. What is wrong with the fields is `400 invalid_form`, with a `path`, a `code` and a `message` for each: `required`, `too_long`, `invalid_email`, `invalid_type`, `invalid_text` or `unknown_field`. A name has at most 200 characters, an address 254 and a message 5000. With several channels and none named, the message has the one that the entry shares with the key, or `null` when there are several.

**The trap** is `website`, a field that people do not see. When there is anything in it, the answer is the same as for a message that was stored, but nothing is stored, sent or announced. The server's log says that it happened, without what was written.

**The limit** is 60 messages in the last hour for each form, or the number in the option `forms: { maxPerHour }`, with `0` for none. Over it, the answer is `429 too_many_messages`, and nothing is stored, sent or announced. The messages in the table are counted, in the transaction that stores the next one and under a lock on the form, so it holds on several servers and keeps nothing about a visitor. Amended 2027-01-02 (D29).

**A store's own check** is the hook `validate` of the workflow. It runs after the fields are checked and before anything is stored, and gets `additional_data` from the body, as on Medusa's routes, which is not stored. Amended 2027-01-02 (D30).

**Old messages** are deleted for good by a job once a day when the option `forms: { keepDays }` is set. Without it, they stay, because an update must not delete anything by itself. Amended 2027-01-02 (D30).

**The event** is `storefront_studio.form.submitted` with `{ id, entry_id, entry_type, block_id, locale, sales_channel_id }`, after the commit. What the visitor wrote is not in it, because an event bus keeps its events. A subscriber reads the message by its id.

**A notification** is sent when the option `forms: { notifications: { to, template } }` has an address. Its name was `formNotifications` until 0.4.0, which still works, but not beside the new one. Amended 2027-01-02 (D36). A subscriber gives it to Medusa's Notification Module for the channel `email`, with a finished subject, text and HTML as `content`. The `data` that Medusa stores with a notification has only ids and the page's title, so that deleting a message leaves nothing of it in Medusa. `template`, by default `storefront-studio-form-message`, is for providers that need a name. A notification that fails is logged and does not touch the message. The log says whether a provider is missing or failed, and never repeats what the provider said, which can quote the message. An event that arrives twice sends one email. Amended 2026-12-29 (D15.2).

**Admins** list, read and delete messages at `/admin/content/form-messages`. In a store with Medusa's roles, reading asks for the permission to read customers, and deleting for the one to delete them: it is the same kind of data. A message cannot be changed. The list is `{ form_messages, count, offset, limit }`, with the filters `q`, `entry_id`, `sales_channel_id` and `created_at`, and is sorted by `created_at` or `name`, the last one first unless `order` says otherwise. Amended 2026-12-29 (D15.2). `POST /admin/content/form-messages/batch` with `{ delete: [ids] }` deletes up to 10,000, all or none, with the same permission, and the list gives up to 10,000 ids with `fields=id`. Amended 2027-01-02 (D31).

**The screen** "Form messages" is as drawn: a list with search, filters and sorting, and a message in a drawer with "Reply by email" and "Delete".

## Consequences

- A message can be read without the page that it came from.
- A form with other fields needs a further column or table, and a way to define them.
- Someone who writes against the route directly gets past the trap, and can use up the limit, which keeps real visitors out for that time. A limit for each visitor's address belongs in front of the server. A captcha stays a candidate of the roadmap. Amended 2027-01-02 (D29).
- An email that was sent is outside of the store, and deleting the message does not reach it.
- Messages are kept until someone deletes them, or for the days that the store chose, which the list says. Amended 2027-01-02 (D30).

## Alternatives

- What the visitor wrote as JSON in `data`, as the spec had it: declined, because the list searches and sorts by it.
- Deleting a page's messages with the page: declined in the spec.
- Keeping what the trap caught, marked as spam: declined; it stores personal data that nobody asked for.
- The message in the event, or in the `data` of the notification: declined, because copies stay there when the message is deleted.
- A permission of the plugin's own: declined, because Medusa's roles could not give it without a change to the store. Medusa can do that now, and content has such a permission ([0026](0026-a-permission-for-content.md)). Messages keep the one for customers, because they are the same kind of data. Amended 2027-01-02 (D32).

## Rules

The rules that follow from this record are in [api.md](../../.claude/rules/api.md) and [content.md](../../.claude/rules/content.md), each with the number of its records.
