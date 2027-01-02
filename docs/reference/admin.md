# The Storefront section

[All pages of the reference](README.md)

Medusa's menu gets one item, **Storefront**, which has a menu of its own with **Pages**, [**Menus**](#menus-in-the-admin), [**Redirects**](#redirects-in-the-admin), [**Posts** and **Categories**](#the-blog), [**Media**](#media), [**Form messages**](#messages-from-visitors), [**Product descriptions**](#product-descriptions) and [**Site settings**](#site-settings). It opens the list of all pages at `/app/storefront/pages`, with each page's address, status, translations, sales channels and last edit. The channels are left out in a store that has only one, and the translations in one without other languages. Titles, addresses, translations and channels are those of the draft.

- **Translations** says "All ready", "1 of 2 ready" or "Not started", over the languages that are on for the page. A language is ready when no text is missing or out of date. Point at it, tap it or go to it with the keyboard to read which languages need work: how many of their texts are missing or out of date, or that they are not started. A page that is off in every language has nothing left to translate, so it says "All ready".
- **On a phone,** a page has its title and its status, and its translations only when they need work. Tap it to open it, tap the translations to read which languages need work, or tap the three dots for its menu. The number of results is shown only when the list has more than one page. The button at the top opens the menu with the sections. In a window that is too narrow for all columns, the list scrolls sideways.
- **Find pages** by searching their titles and addresses, by filtering on status, translations, sales channel and dates, and by sorting. "Incomplete" finds the pages between "All ready" and "Not started". All of it is in the address, so you can bookmark a list.
- **A page with a schedule** has the status "Scheduled", and the time below it. "Schedule failed" means that it was refused at its time. Both can be filtered on, and the other filters leave these pages out. A page that only goes offline by itself stays "Published", with that time.
- **Create,** or a click on a title, opens [the editor](#the-editor).
- **Open live page** opens a published page in a new tab, as visitors see it: at its live address, on the first of your [storefronts](options.md#storefronts) that shows one of its live sales channels. A change that is not published yet makes no difference. When the page is not published, or no storefront shows it, the menu says so.
- **Duplicate** makes a new draft with the same content and a free address.
- **Set as homepage** chooses where a published page is the homepage: by default, or only in some sales channels. The dialog says what each of them shows now. The change is live at once. Untick a channel to give it the default homepage back. A page can be the default only when it is published in all sales channels, and the default can only be replaced.
- **Unpublish** takes a page offline, at once or at a time that you choose, and keeps its draft and history.
- **Delete** removes a page for good, after you type its title.

A homepage has a house beside its title that names its sales channels. It can be neither unpublished nor deleted until another page has taken its place; the menu says so.

[Content types of your store](content-types.md#your-own-content-types) are in the menu under **Your content**. Each has a list like that of the pages, with everything above but the homepage.

The texts are in English.

## Roles and permissions

In a store without Medusa's roles, every admin user can do everything here. In a store with them, a user's role needs the permission `storefront_content` for pages, the blog, your own content types, menus, redirects, site settings, and what describes a product, a collection or a category:

| Permission | Allows |
| --- | --- |
| `storefront_content:read` | To open the content, its preview and its history |
| `storefront_content:create` | To duplicate content, add a redirect, and begin something new, which needs `update` too |
| `storefront_content:update` | To change, publish, schedule, unpublish and restore content, and to choose the homepage |
| `storefront_content:delete` | To delete content and redirects. Without it, the redirects have no checkboxes |

An import of redirects needs `create` and `update`. Images need Medusa's permissions for files, and form messages those for customers. The names of products, collections, categories and sales channels need Medusa's permissions to read those.

**To set it up,** run `npx medusa db:migrate`, which adds the four permissions. A store that gets roles later runs it again then. After that, add the permissions to your roles in Medusa's settings. Medusa's super admin has them all after the migration. Load the admin again to see the change.

**Not tried with real roles yet.** Medusa starts its roles only with a licence key, which we do not have, so this was tested with stand-ins for them. Try it in a copy of your store before you update the live one. If the four permissions are not in Medusa's settings after the migration, add them by hand:

```bash
npx medusa exec ./node_modules/medusa-plugin-storefront-studio/.medusa/server/src/migration-scripts/storefront-studio-content-policies.js
```

It adds only those that are missing, and is safe to run again. Then add them to your roles and load the admin again. If someone still cannot open the content, please [open an issue](https://github.com/twoconstructors/medusa-plugin-storefront-studio/issues).

Without `read`, the sections of content are not in the menu, and their addresses say "Access denied". Without the others, the buttons for them are disabled and say which permission is missing, and without `update` an editor can only be read. The screens of images, form messages and products do the same with `file:read`, `customer:read` and `product:read`, and with `file:create`, `file:update`, `file:delete` and `customer:delete` for their buttons. A user who may only see images or form messages still finds them under **Storefront**. To translate the alt text of an image, a role needs `storefront_content:read` as well. A role that may see images also sees the titles of the content that uses them, also of drafts.

## The blog

**Posts** and **Categories** are in the menu under **Blog**. Both have a list like that of the pages, and are written in [the editor](#the-editor) with drafts, translations, sales channels, the preview and history. There is nothing to set up: a store without a blog leaves both lists empty.

- **A post** has an excerpt, a cover image, an author, a date and any number of categories, and blocks as a page has.
- **The date** is filled in when the post is first published, with the day on which the editor does it, and can be changed. If you empty it later, the next publish brings back the one that was published last. The list and your storefront have the newest date first. A date in the future does not delay a publish. A copy of a post has no date.
- **A category** has a name, an address and a description, and no blocks. Categories have no levels, and nothing to do with Medusa's categories of products. Their list says how many posts each has, drafts included, and leads to them.
- **When a category is renamed, unpublished or deleted,** its posts show that at once and need no new publish. They stay live. A post whose draft still names a category that was deleted shows it as such in the editor, and is published without it.

Your storefront needs a page for a post, one for a category and a list: [the fields](store-api.md#the-fields-of-the-blog), [the list](store-api.md#a-list-of-posts) and [the option `paths`](options.md#paths) say what they get. [With React](../../packages/storefront/README.md#a-blog), the types and an example are there.

## Product descriptions

**Product descriptions**, at `/app/storefront/products`, lists all products of your Medusa store, the last created first. Each has Medusa's plain description beside the status, the translations and the last edit of its rich one, or "None yet".

- **Find products** by Medusa's own search, by filtering on the status of the rich description, and by sorting on the product's title or creation. All of it is in the address, so you can bookmark a list.
- **Write description,** in a product's menu, begins the rich description with Medusa's plain text and its translations, and opens the editor. From then on, click the product's name, or **Edit** in its menu.
- **Open on storefront,** in a product's menu, opens its page in a new tab, on the first of your [storefronts](options.md#storefronts) that shows one of its sales channels. It works without a rich description too. When the product is not published in Medusa, no storefront shows it, or the user may not read sales channels in Medusa, the menu says so.
- **Unpublish** takes the rich description offline and keeps its draft and history. Visitors get Medusa's plain description instead.
- **Delete** removes the rich description for good, after you type the product's name. The product stays.

**On a product's own page in Medusa,** the section **Storefront description** shows the status of the rich description, the start of its text, its blocks, its translations, and who edited it when. **Edit** opens the editor, and closing that leads back to the product's page, or to the list when the product is gone or the description was deleted before the editor could load it. When there is no rich description yet, **Write description** begins one there. The section is at the bottom of the page. Like the other parts of the page, it can be moved with Medusa's own means of arranging it.

In a store with Medusa's roles, a user needs Medusa's permission to read products, and [`storefront_content:read`](#roles-and-permissions), to see the list and the section.

A description opens in [the editor](#the-editor) of the pages, with these differences:

- **The product** is named above the form. Its name, price, photos, address and sales channels stay in Medusa, and **Open product** opens it there in a new tab.
- **The description** is a rich text that is required to publish. Blocks below it are optional, and your storefront shows them below the product.
- **There is no Settings tab.** Switch languages in the summary that **Publish** opens, also when nothing else has changed since the last publish. A language that is off shows Medusa's plain description.
- **The preview** shows the product's page on the storefronts that show one of its sales channels. A product that is not published in Medusa is shown without its name, price and photos. Its description can be published already, and visitors see it once the product is published.
- **When the product is deleted** in Medusa, its description is too. The editor says so if it is open, and the texts can still be copied.

## Collections and categories

**On Medusa's own page of a collection or a product category,** the section **Storefront content** is what **Storefront description** is on a product's: it shows the status, the start of the text, the blocks, the translations, and who edited it when. **Add content** begins it, for a category with Medusa's plain description and its translations, and **Edit** opens the editor. Closing that leads back to the page, or to Medusa's list when the collection or the category is gone or its content was deleted before the editor could load it. There is no list of them in the Storefront section, so the menu beside **Edit** has **Unpublish**, which keeps the draft and the history, and **Delete**, which asks for the name first.

The editor is the one of [a product's description](#product-descriptions), with these differences:

- **The text is optional,** and so are the blocks. Your storefront shows both with the products of the collection or the category.
- **The preview** is on every storefront, because Medusa gives a collection and a category no sales channels. Its address comes from [`paths`](options.md#paths).
- **A category that is not active or is internal,** or is below one that is, can have its content published already. The form says so, and visitors see it once they can see the category.

In a store with Medusa's roles, a user needs Medusa's permission to read collections or categories, and [`storefront_content:read`](#roles-and-permissions), to see the section.

## Menus in the admin

**Menus**, at `/app/storefront/menus`, lists the menus of your storefront with their place, the sales channels that use them, how many items they have, their status and their translations. The channels are left out in a store that has only one.

- **Create** makes a menu for one of the [places](options.md#menus) of your storefront. Its name is only shown in the admin. It starts empty, or as a copy of another menu with its translations. Visitors see it once you publish it.
- **Used by** says who gets the menu: all sales channels that have none of their own in the place, or one channel. A place has one menu for each, so what is taken cannot be chosen, and says which menu has it. A channel's own menu takes over from the default one with its first publish.
- **Delete,** in a menu's menu, first says what visitors have in its place then: the default menu, or none. It is for good, with the translations and all earlier versions.

Click a menu's name to open it. The page shows its place, who uses it and its items. It saves itself, and visitors see nothing of it until you publish. <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with <kbd>Z</kbd> undoes a change, and with <kbd>Shift</kbd> too, redoes it.

- **Add item** asks what the item leads to: a page, a product, a collection, a product category, a web address, or nothing for a heading. Leave the label empty to use the name of what it leads to, in each language. **Save** in the drawer puts the item at the end of the menu. The pencil of a row opens it again.
- **To move an item,** drag it up or down, and to the right to put it under the item above, up to three levels. What is under it goes along. With the keyboard, press <kbd>Space</kbd> on its handle, move it with the arrow keys and press <kbd>Space</kbd> again, or press <kbd>Alt</kbd> with an arrow key. The three dots at the end of a row have the same steps, and **Remove**, which takes out everything under the item too.
- **"Hidden"** in a row says why visitors do not get the item: what it leads to is not published, switched off in the language, not in a sales channel, or deleted, or the item above is hidden. It comes back by itself when that changes. Only an item whose target is deleted stops a publish.
- **The language** is chosen at the top, in a store that has more than one. Open an item to translate its label, or to give it another link there. It is saved as you type, and shows what visitors see in every language. A text that was changed in Medusa has its two versions to choose from. Add, move and remove items in the original.
- **Publish** opens a summary of what is different first, with a switch for each language. A language that is off shows the original menu.
- **Rename**, **History** and **Delete** are in the menu at the top. History works as for [site settings](#site-settings).

## Redirects in the admin

**Redirects**, at `/app/storefront/redirects`, lists the addresses of an earlier shop or website, and where visitors who open them are sent. The addresses that a page had before are not in it: those work by themselves. Your storefront has to [ask for redirects](store-api.md#get-storecontentredirects).

- **Create** takes the old address, also as a whole link, and what it leads to: a page, a product, a collection, a category, other content, or a web address. In a store with several sales channels, it can be for one of them. **What visitors get** shows both addresses on your storefront. A redirect counts as soon as it is saved.
- **"Page is live here"** means that visitors see what is live at the old address, and not the redirect. The drawer says what it is, also before you save. **"Target is offline"** means that visitors cannot see what the redirect leads to, so they get your "not found" page. You can prepare such a redirect before a page goes live: the drawer marks drafts in its list, and says so once one is chosen. Both end by themselves when that changes. "Page is live in some channels" is for a redirect for all channels that only some visitors miss.
- **Import** reads a CSV file with the old address, where it leads and, if it is for only one, the sales channel. It first says how many redirects are added, how many change and which lines are left out, and why. Nothing changes before you click **Import** in the drawer. There is a template to start from.

## Site settings

**Site settings**, at `/app/storefront/settings`, has what every page of your storefront shares: the name, the logo and the text of the footer, the contact details, an announcement, the social links, and the texts and the image for search engines and shared links that a page without its own gets. Your storefront reads them from [one route](store-api.md#get-storecontentsettings).

- **Nothing is stored** until the first change. From then on, the form saves itself like [the editor](#the-editor), and visitors see nothing of it until you publish. <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with <kbd>Z</kbd> undoes a change, and with <kbd>Shift</kbd> too, redoes it.
- **Publish** opens a summary of what is different first. Only the name of the site is required, and an address for each social link.
- **Add link** adds a social link. Choose its network, or "Other", and type its address. The bin removes it, and asks first when it has an address.
- **The language** is chosen at the top, in a store that has more than one, and works as in [the editor](#the-editor): each text has its original above it, and one that was changed in Medusa has its two versions to choose from. A social link can have another address in a language. Add and remove links, and choose their network, in the original.
- **To switch a language on or off,** use the summary that **Publish** opens, also when nothing else has changed since the last publish. A language that is off shows the original settings.
- **History,** the clock at the top, lists the published versions. Click one to read what restoring it changes in your draft. **Restore as draft** puts it in the place of the draft, and asks first when the draft has changes that are not published. Visitors see nothing until you publish.

These are the default settings. They apply to every sales channel that has no settings of its own.

**In a store with several sales channels,** a bar above the form says who uses the settings that are open, and **Settings for** chooses others. What you changed is saved first. A channel's own settings have an address of their own, such as `/app/storefront/settings/sfentry_01…`.

- **Add for a channel** gives a sales channel its own settings. They start as a copy of the default ones, with the translations, or empty. Visitors get them when you publish them, and the default ones until then.
- **The two are never mixed.** From its first publish on, the channel uses only its own settings: later changes to the default ones do not reach it, and a field that you leave empty stays empty.
- **To go back to the default settings,** use **Delete these settings** in the menu at the end of the bar. They take over at once. The channel's own are deleted for good, with their translations and their history. The default settings cannot be deleted.
- **When a sales channel is deleted** in Medusa, its settings are too.
- **When your role may not see sales channels,** they are shown without their names, and you cannot add settings for one.

**Below the form** is the installed version of the plugin, whether there is [a newer one](options.md#newer-versions), and a link to the changelog.

## The editor

The editor changes a page's draft, in the original and in the [languages](options.md#languages) of your store. Visitors see nothing of it until the page is published.

- **It saves by itself,** about half a second after you stop typing, and says so at the top. A new page is stored at the first change. When you close the editor, it saves first, and asks only if that fails. When you close the browser tab, the browser asks while something is not saved.
- **The language** is chosen at the top, in a store that has more than one. The list says for each how many texts are missing or out of date, that it is translated, or that it is off for the page. **Content** and **Settings** follow it. Blocks, and the questions of an FAQ, are the same in every language, so they are added, moved, duplicated and removed in the original. What is not a text, a link or an image is chosen there too, such as the side that an image is on and the products of a grid. A country is part of a language's name only where your store has the same language twice.
- **In a language,** each text has its original above it and says whether it is translated, missing or out of date. What is missing shows in the original on your storefront. **Next missing** leads to the next text without a translation, also in a closed block, in a closed question and under **Settings**. Emptying a translation removes it. A link and an image are the same as in the original until you choose **Change**, and count as neither missing nor out of date.
- **When you change an original,** its translations are out of date, but stay live with the next publish. The language shows the new wording and the old one. Change the translation, or click **Still correct** to keep it.
- **A text that was changed in Medusa,** under Settings → Translations, is live already but not in the draft. The editor counts these texts above the form, and **Next change** leads from one to the next. In place of its field, each shows the text **In this draft** and the one that is **Live now**. **Keep the draft** puts the draft's text in the place of Medusa's with the next publish, and **Use the live text** takes Medusa's into the draft, as a translation of the original as it is now. An image is shown with its picture and its name. What is not valid, such as broken rich text, an unsafe link or an image that does not exist, cannot be taken. The page can be published when all of them are settled, also those in a language that your store does not have any more: the original shows these above its form.
- **An entry of [your store's own types](content-types.md#your-own-content-types)** has its fields between the title and the blocks, and a list among them works like the questions of an FAQ. Everything else is as for a page.
- **The address** is below the title and follows it until you change it yourself or the page is published. From the first publish on, it is under **Settings**, also when the page is unpublished later. That of a post is there from the start. It can have slashes, such as `/about/team`.
- **Old addresses** are listed there too, once the page has had another one, each in its language. Visitors who open one are sent to the page, if [your storefront asks for it](store-api.md#get-storecontentredirectstypeslug).
- **Blocks** are listed below the title, each closed with its first text below its name, or with what it needs when it has none. Click it to edit its fields. **Add block** opens a drawer with a small drawing of each block and a search, and puts the new one at the end. The blocks that [your store defines](blocks.md#your-own-blocks) are under **Your blocks**, and work like the others. A block that is [switched off](blocks.md#switch-off-change-or-remove-a-block) is not in the drawer and cannot be duplicated, but can be edited where it is.
- **Blocks, questions and chosen products can be dragged,** with the mouse or a finger: a block and a question by the handle at its left, and a product by itself. With the keyboard on it, <kbd>Space</kbd> picks it up, the arrow keys move it, <kbd>Space</kbd> puts it down and <kbd>Escape</kbd> puts it back.
- **A block's menu** duplicates it with its translations, moves it up or down, or removes it. In a store with several languages, **Show in languages** limits it to some of them, and its row then names them. Removing one asks first when it has any content. With the keyboard on the button that opens a block or on its menu button, <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> moves it too.
- **The questions of an FAQ** are rows in its form, up to 100. Click one to open its question and answer. **Add question** adds one at the end. An open row has a menu that moves it up or down, and so does <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> on any row, or dragging it by its dots. The bin of an open row removes it with its translations, and asks first when it has any content. In a language, each row says how many of its texts are missing or out of date.
- **Any other list,** such as the members in a block of your own, works like the questions of an FAQ.
- **When a block was changed in the store's code,** what the page has from before stays until you take it out, and a save never loses it. A block that the store no longer has says so in its row. Open it to copy what is in it; it can be moved and removed, but not edited or duplicated. A field that no longer exists is below the others, with all its texts, **Copy** and **Take out**, and stops no publish. A value that does not fit its field any more is marked there: type or choose another one, or take it out. All of that is in the original, except a text that does not fit in one of your store's languages, which is in that language. Duplicating a block leaves these out.
- **A Product grid** shows chosen products or a collection. Choose which at the top of its form; the other choice is kept, and is there again when you switch back. **Limit** is the most products that visitors see, from 1 to 100.
- **To choose products,** click **Choose products**, or **Edit** when there are some. A drawer lists the products of your Medusa store, with a search, filters and sorting. Tick up to 100. They are added in the order in which you tick them, after those that are there, and a tick stays while you search or turn the page. **Save** puts the choice in the form, and **Cancel** leaves it as it was. Drafts are marked, and can be chosen too: visitors do not see a product until it is published and in the storefront's sales channel.
- **A chosen product's menu,** which opens when you click the product, moves it earlier or later, or removes it. <kbd>Alt</kbd> with <kbd>↑</kbd> or <kbd>↓</kbd> on the product moves it too.
- **A product or a collection that was deleted** in Medusa says so in the form. A deleted product goes from the live page by itself. The page cannot be published until you remove it or choose another one. When the names could not be loaded, or your role may not see them, the form says that instead and keeps the choice.
- **A link of a button** is typed, or chosen with the button beside it: a page, an entry of your store's own types, a product, a collection or a product category, by its name. A chosen one goes along when the address changes, and the field says why visitors do not see it now, such as for a page that is not published.
- **Rich text** has two sizes of headings, bold, italic, bulleted and numbered lists, line breaks and links. Text that you paste keeps these and loses everything else, such as colours, images and unsafe links; a table becomes a line of text for each row. <kbd>Alt</kbd> with <kbd>F10</kbd> goes from the text to its buttons, and the arrow keys go from one to the next.
- **An image** shows its picture, its name and its alt text. **Add image** or **Replace** opens the library of [Media](#media) beside the form, with the same search, filters and sorting. Choose an image and click **Use image**. **Upload** adds new ones there, or drop them on the library; the first of them is then chosen. The bin takes the image off the page and keeps it in the library.
- **The alt text** of the chosen image can be changed there too. It is saved with the image when you click **Use image**, so it is live at once wherever the image is used. In another language, the field still has the original's alt text; translate it in Media.
- **An image that was deleted** shows as "Missing image", for example after an earlier version was restored, and its field and its closed block say so. The page cannot be published until you choose another one or remove it.
- **Settings** has the address of a page that was ever published, the sales channels, and the title, the description and the image for search engines and shared links. The channels are left out in a store that has only one. In another language, it has what that language has of its own: a switch that shows the page there or not, its address, and its texts and image for search engines and sharing. Below them it names what is the same in every language, and a link leads there.
- **An address in another language** is the original's while its field is empty, and the field shows which one that is. When another page has it, the list of languages at the top says **Address in use**, and the other languages have a link to it above the form.
- **A language that is switched off** gives "page not found" for the page, from the next publish on. Its translations are kept, and so is its address: no other page in the same sales channels can have it in that language. A homepage that is off in a language still opens at `/`, in the original.
- **A value that cannot be saved,** such as an address with a space or a link to `example.com` without `https://`, is marked at its field, and at its block while that is closed. The rest is saved without it.
- **Undo and Redo** are above the preview. They take back what was changed since the page was opened, one change at a time, in every tab and language, and lead to where it was. <kbd>Ctrl</kbd> or <kbd>Cmd</kbd> with <kbd>Z</kbd> undoes, and with <kbd>Shift</kbd> too, or <kbd>Ctrl</kbd> with <kbd>Y</kbd>, redoes. An undo changes the draft, also after a publish, and never what is live. What this store no longer allows cannot come back: the editor asks before it is taken out.
- **Publish** saves what is open and opens a summary: what is different from the live version, how far each language is translated, with a switch for each, and the sales channels. **Publish** there makes the page live, and **Cancel** leaves everything as it was. The fields cannot be changed until the publish is done, and a message then says that the page is live. **Open page** in it opens the page in a new tab, on the storefront that the preview is on. The keyboard cannot reach that message while the editor is open; use **Open live page** in the list's menu instead. When the **Publish** button cannot be used, point at it, tap it or go to it with the keyboard to read why: nothing has changed since the last publish, or a change is not saved.
- **To publish later,** choose **At a chosen time** in that summary, and a time at which it goes offline again if you need one. What goes live is the draft as it is then: a note above the form says when, and whether you have changed anything since. **Include changes** schedules the draft again, and **Change time** moves or removes the schedule and keeps its content. When it is refused at its time, the note says why, and the admin gets a notification. Settings and menus can be scheduled too, and never go offline.
- **History** lists the draft and below it every published version, with its time, who published it and **Live now** on the one that is live. Click a version to see it in the preview, in the language and on the storefront that are chosen at the top. **Restore as draft** above the preview puts it in the place of the draft, and asks first when the draft has changes that are not published. Visitors see nothing until you publish. What you did before cannot be undone after that. An image that was deleted since, and what no longer fits a block, are marked at their fields. When the connection is lost meanwhile, nothing can be changed until the editor has found out whether the version was restored.
- **When something is missing or wrong,** nothing is published, and a list above the form has all of it at once. Click an entry to go to its field. A closed block says how many it has, and names a field that is still empty in place of its text. An entry disappears when you change its field. For a text in another language, that changes the language too. What the editor does not show, such as an address in a language that your store does not have any more, cannot be clicked and says where to solve it. A text that was changed in Medusa while the editor was open is listed too, and its entry leads to the choice.
- **An address that another published page has** is marked while you edit, as soon as it is saved, with the name of that page and the sales channels that both are in. The page can be published only with another one. Each language is checked by itself: the German address of one page can be the Latvian one of another. When the original's address is in use in one language only, give the page an address of its own there.
- **When someone else saved the page** in the meantime, nothing is published, and nothing of theirs is overwritten. The editor says who it was and lists your changes that are not saved. Copy the texts that you want to keep, one by one or all at once, and load the other version to go on from there. A rich text is copied without its formatting.
- **Without a connection,** what you typed stays on the screen. The editor says that it is not saved, and tries again by itself until it is. Only when the connection is lost while a new page is being created, it asks you first, because the page may exist already. A publish is never tried again by itself: when its answer was lost, the editor finds out whether the page is live, and otherwise you publish again.
- **When the page was deleted or your login has ended,** the editor says so, and the texts can still be copied. After an ended login, sign in again in another tab and try again.
- **The preview** beside the form shows the draft on your real storefront, as soon as each change is saved, in the language that you edit. It stays where you scrolled to. Above it are the page's address in the original, the widths of a desktop, a tablet and a phone, and buttons that reload it or open it in a new tab. A tab works for 15 minutes. Links in the preview are not followed, and forms are not sent.
- **With several [storefronts](options.md#storefronts),** choose one at the top. It lists those that show one of the draft's sales channels, or one of those that a chosen version was for, and changes only the preview.
- **When there is no preview,** its place says why: no storefront is set up, none shows the page's channels, the page has no blocks yet, or the storefront does not answer, with what to check.
- **On a phone,** the form and the preview are two tabs, and the preview has no address or buttons above it, except **Restore as draft** for a version of the history.
- **When Medusa's translations could not be read,** the editor says so, with **Try again**, because nobody knows then whether a text was changed there. You can go on editing, and a publish still finds out.

## Media

**Media** has the [images](admin-api.md#images) of the library at `/app/storefront/media`, each with its name and the number of pages that use it, in a draft or live. The last uploaded comes first.

- **Find images** by searching their names, by filtering on use, type and the date of the upload, and by sorting. All of it is in the address.
- **Upload** opens a drawer. Drop images there, or click to choose them, several at once. JPG, PNG, WebP, GIF and SVG are accepted, up to 20 MB each. While the library is empty, you can also drop them on the page itself.
- **Each file has its own progress,** and one that is refused does not keep the others out. Three are sent at a time. Cancel one with its cross. An image that was stored already is deleted again. When that fails, or nobody can say whether it was stored, the file stays in the drawer, which tells you to look in the library. If you cancel in the very last moment, an image can show up in the library without a message.
- **You can go on working:** uploads continue when you close the drawer or open another screen of the admin, and Media says how many are left. When you close the browser tab, the browser asks first.
- **When you sign out,** files that still wait are not sent. You find them in the drawer after you sign in again in the same tab. When someone else signs in there, your uploads end, and that person sees nothing of them.
- **When one failed,** the drawer says why, and has **Send again** where that can help. When the server's answer was lost, or was an error of the server, the image may be in the library already, so look for it before you send it again.

Click an image to open it. It has an address of its own, such as `/app/storefront/media/sfimage_01…`.

- **The file name** is what the library calls the image. Visitors do not see it.
- **The alt text** is read out to people who cannot see the image. It is the same everywhere the image is used. There is no draft: visitors get it as soon as you click **Save**.
- **In a store with several languages,** choose one above the image to translate the alt text. The original is above the field. An empty translation shows the original. The rest of the drawer is only in the original.
- **Used in** lists the pages, product descriptions and [site settings](#site-settings) that use the image, in a draft or live, in any language. Settings of one sales channel name it. Click one to open it.
- **What you did not save** is lost when you close the drawer, choose another language or go to another page, so you are asked first.
- **When the answer to a save is lost,** the drawer looks whether it was made. When it cannot find out, it says that your changes may be saved already. Click **Save** again: it looks first, and sends only what is missing.
- **Delete** removes the image and its file for good. It cannot be used while a page uses the image. When only earlier versions of pages do, you are told which ones, because the image would be missing if you restored one.
- **When someone was faster:** if a page has started to use the image, it is not deleted, and the drawer shows the page. If someone has deleted the image while it was open, the drawer says so, and you can still copy your texts. When two people change the same text, the last one wins.

## Messages from visitors

**Form messages**, at `/app/storefront/messages`, has what visitors sent through the [Contact form](store-api.md#post-storecontentformsentry_idblock_id) of a page or a product's description, the last one first. Each has the title that the page had then, and in a store with several sales channels the one it was sent from, or "Unknown" when that was not clear.

- **Find messages** by searching names, email addresses and texts, by filtering on sales channel and date, and by sorting. All of it is in the address.
- **Click a name** to read the message. It has an address of its own, such as `/app/storefront/messages/sfmessage_01…`.
- **Reply by email** opens your own mail program with the visitor's address. The plugin does not send or keep your answer.
- **Delete** removes a message for good, also from the database. A message stays when its page is changed or deleted. It is personal data, so delete it when you no longer need it, or have the old ones [deleted by themselves](options.md#how-long-messages-are-kept).
- **In a store with Medusa's roles,** a user needs the permission to read customers to see the messages, and the one to delete customers to delete them.

You can also get [an email about each message](options.md#emails-about-form-messages).
