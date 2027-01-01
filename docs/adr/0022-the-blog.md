# 0022. The blog

- Status: accepted
- Date: 2027-01-01
- Supersedes: none

## Context

A post of a blog is a page with an excerpt, a cover, an author, a date and categories. [0020](0020-custom-content-types.md) made the list, the editor, the preview, paths and links work for any type with an address, and kept the names `post` and `post_category`. What a type of a store cannot have is an order of its own, a filter in the Store API and a relation to other entries. The time of the last publish, `published_at`, cannot order posts, because a corrected typing mistake would bring an old post to the top.

## Decision

**`post` and `post_category` are content types of the plugin,** each with a table, a place in the group "Blog" of the section's menu, and a key in the option `paths`: `/blog/:slug` and `/blog/categories/:slug`. A category is an entry without blocks, so it has drafts, versions, languages, sales channels, search texts and a preview as everything else.

**The categories of a live post are rows of a join table,** `storefront_studio_post_in_category`, with the post, the category and its place. The draft and every version have them as a list of ids, in the field kind `entries`, because those are snapshots. A publish, an unpublish and an undo write the rows with the other live rows of the post. The table refers to both entries in the database, which refuses one that is not there and takes the rows away with either. A write locks the categories first, so that none is deleted before its rows are there. Every answer looks for the categories among the live entries, with the same lookup as for a link, and leaves out what the visitor cannot reach. Amended on 2027-01-01: they were a list of ids in the post's own row at first, and the owner chose the table, as the spec had it. The Store API returns them as `[{ id, title, slug, url }]` in the language of the answer. Nobody has to publish a post again when a category is renamed, unpublished or deleted.

**A publish leaves out a category that does not exist any more** and does not refuse it, other than a product or a link that is gone. A post reads the same without it.

**A post has a date, and its first publish fills it in** when it is empty, in the draft and in the version alike. The admin sends the editor's own day as `today`, and without it the server takes the day in UTC. Every later publish of a post with an emptied date takes the one of the last published version, so that no old post comes back as new. A date in the future does not delay a publish.

**The Store API has posts in the order of their date,** the newest first, and those of one day by when they were created. `category` filters by the address of a category in the language of the answer, because that is what a storefront's page of a category knows. An address without a live category gives a `404`. For any other type the filter is refused.

**Both the field for entries and the date that fills itself in stay inside the plugin.** Stores get no helper for them, by record 0020.

## Consequences

- A category that is published again is back on its posts at once, because its rows stay while it is offline. One that is deleted is gone from all of them, also from those whose draft still names it.
- The migration moves the ids out of the posts that were live before the table, and its way back puts them there again.
- A publish can change the draft. The time of its last save moves with it, and an editor that is open takes the date over from the answer.
- The Store API reads the categories of every list of posts. They are few, and come in one query for each answer.
- A post whose address begins with `categories/` would be hidden by the path of the categories once addresses can have slashes. Another path of the two in the option solves it.
- A content type of a store that has one of the two paths stops the start after the update, until one of them has another path.

## Alternatives

Chosen by Claude while the owner was away, for the owner to look at, in [the plan](../plan/D22.md), except the first, which is the owner's choice:

- The ids of the categories in the post's own row, as the products of a product grid are: no second place for them, but nothing in the database that checks or finds them, and not how Medusa stores such a relation.
- The date of the day on which a post is created: a post that waited for a month would be a month old on its first day.
- The id of a category as the filter: a storefront would have to ask for the category first.
- Medusa's product categories for posts: they are a tree for products, with their own rules for who sees them.

## Rules

The rules that follow from this record are in [content.md](../../.claude/rules/content.md), each with the number of its records.
