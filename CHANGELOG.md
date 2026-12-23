# Changelog

## Unreleased

- Pages through the API: drafts with Hero and Rich text blocks, publishing, history, and reading live pages from the Store API (D1).
- Sales channels and homepage: a page can be in all sales channels or in chosen ones, a storefront gets only the pages of its own channels, and each channel can have its own homepage, set through the admin API and read at `/store/content/home` (D2).
- Languages: a page can be translated into the languages of the Medusa store, with an address of its own in each, and the Store API answers in the language of `?locale=` or `x-medusa-locale`, with the original for what is missing. Texts edited in Medusa's own translation screen are never overwritten unseen (D3).
