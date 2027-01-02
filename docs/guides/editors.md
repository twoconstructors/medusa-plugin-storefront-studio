# Guide for editors

How to write what visitors see around your products: pages, a blog, menus, product descriptions and the details that every page shares. You need a login to your store's Medusa admin and nothing else.

Nearly everything is under **Storefront** in the admin's menu. Two things to know first:

- **What you write is a draft.** Pages, posts, product descriptions, menus and site settings are saved by themselves while you type, and visitors see nothing of it until you click **Publish**.
- **What you publish can be taken back.** Earlier versions are kept, and you can restore one.

Four things are live at once: the alt text of an image, the choice of the homepage, a redirect, and whatever you unpublish or delete. **Deleting is for good,** with the translations and all earlier versions. To take a page, a product description or the content of a collection or a category offline and keep it, use **Unpublish**.

- [Make a page](#make-a-page)
- [Publish it](#publish-it)
- [Choose the homepage](#choose-the-homepage)
- [Change a page that is live](#change-a-page-that-is-live)
- [Translate a page](#translate-a-page)
- [Use images](#use-images)
- [Write a blog](#write-a-blog)
- [Write other content of your store](#write-other-content-of-your-store)
- [Build a menu](#build-a-menu)
- [Send visitors on from old addresses](#send-visitors-on-from-old-addresses)
- [Describe a product](#describe-a-product)
- [Add content to a collection or a category](#add-content-to-a-collection-or-a-category)
- [Fill in the site settings](#fill-in-the-site-settings)
- [Read messages from visitors](#read-messages-from-visitors)
- [When something is in the way](#when-something-is-in-the-way)

## Make a page

![The list of pages, with a search, filters, and the status and translations of each page](images/pages.png)

1. Open **Storefront → Pages** and click **Create**.
2. Type a title. The address below it follows the title, such as `/about-us` for "About us". You can change it, also to one with slashes, such as `/about/team`.
3. Click **Add block** and choose what the page begins with.
4. Fill in the block's fields. The preview on the right shows the page on your real storefront.
5. Add more blocks. Drag one by the handle at its left to move it.

![The editor, with the page's blocks on the left and the live preview on the right](images/editor.png)

| Block | Use it for |
| --- | --- |
| **Hero** | The top of a page: a large heading with an image and a button |
| **Image with text** | A picture beside a text, on the left or the right |
| **Product grid** | Products that you choose, or a collection |
| **Rich text** | Longer texts with headings, lists and links |
| **FAQ** | Questions that open to show their answer |
| **Contact form** | A form whose messages you read in the admin |
| **Call to action** | A short text with one button, often at the end |

Your developer can switch blocks off, and add others under **Your blocks**.

**For a link,** use the button beside the field, say what it leads to, and choose the page, post, product, collection, category or [other content](#write-other-content-of-your-store) from the list. Each has its address below its name, or says that visitors don’t see it yet. The link then still works when its address changes. Type an address only for other websites, and begin it with `https://`.

**Made a mistake?** Press <kbd>Ctrl</kbd> or <kbd>⌘</kbd> with <kbd>Z</kbd>.

## Publish it

![The summary before a publish, with what changes for visitors and a switch for each language](images/publish.png)

1. Click **Publish**. A summary shows what is different for visitors.
2. Check it, and click **Publish** in the summary.

The page is live at once. If something is missing, nothing is published, and a list above the form says what. Click an entry to go to its field.

**To take a page offline,** choose **Unpublish** in its menu in the list, the three dots. It goes offline at once, or **At a chosen time**. The draft and all versions stay.

## Publish it later

1. Click **Publish**, and choose **At a chosen time**.
2. Fill in **Goes live**, in the time zone of your computer. Fill in **Goes offline** too if the page is for some days only, such as a sale.
3. Click **Schedule**.

The page goes live by itself, up to a minute after that time, and nobody has to be there. A blue note above the form says when.

- **What goes live is the page as it was when you scheduled it.** You can go on working on it. The note then says that your changes are not included. Click **Include changes** if they should be.
- **To choose another time,** or to remove the schedule, click **Change time** in the note. The content stays as it was scheduled.
- **To publish it earlier,** click **Publish** and choose **Now**. That takes the schedule away.
- **When it cannot go live at its time,** because another page got its address for example, visitors see no change. Medusa's bell shows a notification, the list says "Schedule failed", and a red note in the page says why. Correct that, and click **Schedule again**.
- **In the list,** filter by the status "Scheduled" to see all that is waiting.

Posts, descriptions, menus and site settings can be scheduled in the same way. A homepage, menus and site settings never go offline, so they have no second time.

## Choose the homepage

1. Publish the page.
2. In the list, open its menu and choose **Set as homepage**.
3. Choose whether it is the homepage by default, or only in some sales channels, and click **Set homepage**.

The change is live at once. The homepage has a house beside its title. It cannot be unpublished or deleted until another page has taken its place.

## Change a page that is live

Click its title, change what you want, and publish again. Until then, visitors see the page as it was.

**To go back to an earlier version,** open **History** in the editor. Click a version to see it in the preview, and **Restore as draft** to work with it. Then publish.

**To try something without risk,** choose **Duplicate** in the page's menu and work on the copy.

**When a colleague saved the same page** in the meantime, the editor says who it was, and nothing of theirs is lost. Copy your texts from the list that it shows, load the other version, and put them in.

## Translate a page

Your store needs more than one language for this. Otherwise the admin shows nothing of it.

![The editor in German, with the original above each text and what is still missing](images/translate.png)

1. Choose the language at the top of the editor.
2. Type the translation below each original. **Next missing** leads to the next text without one.
3. Under **Settings**, give the page an address in that language, and a title and a description for search engines.
4. Publish.

- **What you leave empty** shows in the original. You can publish a page that is half translated, or switch the language off until it is ready, under **Settings** in that language or in the summary.
- **When the original changes,** its translations are marked as out of date and stay live. Change them, or click **Still correct**.
- **Blocks are added, moved and removed in the original.** To show one in some languages only, use **Show in languages** in its menu.

## Use images

**Media** has every image that you have uploaded. JPG, PNG, WebP, GIF and SVG work, up to 20 MB each.

- **Upload** in Media, or right where you need the image, with **Add image** in a block.
- **Write an alt text** for each image that says something. It is read out to people who cannot see it. Describe what is in the picture, such as "Linen towels on a wooden table". Leave it empty for mere decoration. Click **Save** in Media, or **Use image** in a block: an image does not save itself.
- **Translate the alt text** in Media: open the image and choose the language above it.
- **An image that a page uses cannot be deleted.** The image says which pages those are.

## Write a blog

A post is made as a page is, with blocks, a preview and translations. **Storefront → Posts** has all of them, the newest first.

1. Open **Storefront → Categories** if you want to sort your posts, and create and publish one for each subject, such as News. These are not the categories of your products.
2. Open **Storefront → Posts** and click **Create**.
3. Write the title and the excerpt, which is the short text in the list of posts. Choose a cover image, and type who wrote it.
4. Click **Choose** beside **Categories** and pick any number of them. **Create a category** makes one right there. It starts as a draft, so publish it under **Categories** when it is ready. One that has this name already is chosen instead.
5. Add blocks for the post itself, and click **Publish**.

**The date** is filled in when you publish for the first time. Change it under the fields of the post if it should say another day. The newest date is first on your storefront. A post with a date in the future is not held back: visitors see it as soon as you publish.

**Changing a category** changes it on all its posts at once when you publish it. If you unpublish or delete one, its posts stay live and only lose the category. The list of categories says how many posts each has, and a click on the number shows them. So does **Show posts** in the category itself.

## Write other content of your store

Your developer can add other kinds of content than pages and posts, such as shop locations or events. Each has its own list under **Your content** in the menu on the left, and works as a page does: a draft that is saved by itself, a preview, translations, **Publish** and a history.

What is different is that such an entry has fields of its own, such as a street address or opening hours. They are between the title and the blocks. Opening hours and the like are a list: click a row to change it, to move it or to take it out, and **Add** below the last one. A kind of content can also have no blocks at all.

Links and menus can lead to these entries too: choose the kind of content, and then the entry by its name.

## Build a menu

![The page of a menu, with items below each other and a heading that has two items under it](images/menu.png)

1. Open **Storefront → Menus**. Open a menu, or click **Create** and choose its place, such as the header.
2. Click **Add item** and choose what it leads to. **Heading** is for an item that only has others under it.
3. Leave the label empty to use the name of what the item leads to, and click **Save**.
4. Drag an item up or down, and to the right to put it under the one above. There can be three levels.
5. Click **Publish**.

An item that says **Hidden** is not shown to visitors, and says why, such as a page that is not published yet. It comes back by itself, unless what it leads to was deleted.

## Send visitors on from old addresses

When a page here gets another address, its old one leads there by itself. **Storefront → Redirects** is for all other addresses, such as those of the shop that you had before.

1. Click **Create**.
2. Paste the old link. Only the part after your domain is kept, such as `/shop/towel.html?id=12`.
3. Choose what it leads to, such as a product, and then which one. The redirect follows it when its address changes. You can choose a draft too, and prepare the redirect before the page goes live.
4. Look at **What visitors get**, and click **Save**. It works at once.

**For many addresses at once,** click **Import** and choose a CSV file, which Excel, Numbers and Google Sheets can save. **redirects-template.csv** in the same place shows how to arrange it. You see first how many redirects are added and changed, and which lines are left out and why. Nothing changes until you click **Import** below. You can correct the lines in the file and import it again.

**To delete several,** tick them in the list and click **Delete** in the bar below. **Select all** there takes all that your search and filters find, on every page.

| Status | What it means |
| --- | --- |
| **Active** | Visitors are sent on |
| **Page is live here** | You have a page at the old address, and visitors see that one. The redirect works when the page is unpublished or gets another address |
| **Page is live in some channels** | The same, but only for visitors of some sales channels |
| **Target is offline** | What it leads to is not published, or was deleted. Visitors see "page not found" until you publish it or choose something else |

## Describe a product

Medusa's own description of a product is plain text. Here you can write one with headings, lists and links, and add blocks below it.

1. Open the product in Medusa, and click **Write description** in the section **Storefront description** at the bottom. Or find it under **Storefront → Product descriptions**.
2. The editor begins with Medusa's text. Change it, and add blocks if you want.
3. Click **Publish**.

The product's name, price and photos stay in Medusa. **When you delete a product, its description is deleted for good.**

## Add content to a collection or a category

The page of a collection or a product category can have a text and blocks beside its products, such as a banner.

1. Open the collection or the category in Medusa, and click **Add content** in the section **Storefront content**. A category has it on the right, and a collection at the bottom.
2. Write a text, add blocks, or both.
3. Click **Publish**.

To take it offline, choose **Unpublish** in the menu beside **Edit**. Its name and products stay in Medusa. **When you delete a collection or a category, its content is deleted for good.**

## Fill in the site settings

**Site settings** has what every page shares: the name and logo, the footer, your contact details, an announcement, your social links, and the texts that search engines get for a page without its own. Fill in what you have, and click **Publish**. Only the name is required.

In a store with several sales channels, each can have settings of its own. It then uses only those, and nothing of the default ones.

At the bottom is the version of Storefront Studio. When it says that a newer one is available, **What's new** lists what changed, and your developer can install it.

## Read messages from visitors

**Form messages** has what people sent through a contact form. Click a name to read a message. **Reply by email** opens your mail program.

A message is personal data. Delete it when you no longer need it. Deleting the page does not delete it. Your developer can have old messages deleted by themselves, and the list then says after how many days.

To delete several at once, tick them in the list and click **Delete** in the bar below. **Select all** there takes all that your search and filters find, on every page.

A form takes only so many messages in an hour, 60 unless your developer chose another number. Visitors are then asked to try again later. When spam has used that up, deleting it makes room again.

## When something is in the way

| What you see | What it means |
| --- | --- |
| **Publish** is grey | Point at it to read why. Often nothing has changed since the last time |
| "Not saved" | The connection is lost. Leave the page open: it tries again by itself |
| "Visitors may not find this page" below an address | The shop has something else at such addresses, such as a product at `/products/towel` or a post at `/blog/linen`. You can publish, but choose another address unless your developer says that it works |
| "Scheduled" | It goes live by itself, [at the time below the status](#publish-it-later) |
| "Schedule failed" | It did not go live, or offline, at its time. Open it to read why |
| An address is in use | Another published page has it. The message names that page |
| "Missing image" | The image was deleted. Choose another one, or remove it |
| A text shows "In this draft" and "Live now" | Someone changed the text in Medusa's own translation screen. Choose which one stays |
| A page is live, but its link gives "page not found" | It may be switched off in that language, or not be in that sales channel. Choose the language at the top and look under **Settings**; the sales channels are there in the original |
| No preview | A new page needs a block first. Otherwise the place of the preview says what to ask your developer |
