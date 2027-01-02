---
paths:
  - "packages/plugin/src/images/**"
  - "packages/plugin/src/definitions/images.ts"
  - "packages/plugin/src/modules/storefront-studio/service.ts"
  - "packages/plugin/src/modules/storefront-studio/data/images.ts"
  - "packages/plugin/src/modules/storefront-studio/domain/images.ts"
  - "packages/plugin/src/modules/storefront-studio/models/image*.ts"
  - "packages/plugin/src/workflows/**"
  - "packages/plugin/src/api/admin/content/images/**"
  - "packages/plugin/src/api/utils/read-upload.ts"
---

# Rules: The library of images

The numbers at the end of a rule are its records in `docs/adr`. Open one when the line is not enough.

- **Uploads.** Take the type and the measures of a file from its bytes, never from its name or the type that was sent. Refuse an SVG with anything that is not on the list of allowed parts, and never repair one. Make the stored file's name on the server. (0011)
- **Image use.** Every write of a version writes its rows in the usage table in the same transaction, under a shared lock on its images, taken first and in sorted order. Delete an image only under its row's lock, never while a draft or a live version names it in a field that is defined, and the file after the commit. (0011, 0003, 0012)
- **Missing images.** Keep an image that does not exist in a draft with the warning `unknown_image`, refuse it on a publish, and never let it break an answer of the Store API. (0011)
- **Alt text.** Write an image's translations only in a save or a delete of the image, through the Translation Module's service and under the image's row lock, and put them back when it fails. Send `storefront_studio.image.updated` with the live entries that use it when an alt text has changed. (0011, 0005, 0007)
