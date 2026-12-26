import { adminImagesMiddlewares } from "../../admin/content/images/middlewares"
import { readUpload } from "../../admin/content/images/read-upload"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. This compares what the routes ask Medusa to check.
describe("the permissions of the image routes", () => {
  it("are Medusa's own on files, and checked before anything else", () => {
    const asked = adminImagesMiddlewares.map(
      ({ method, matcher, middlewares }) => [
        `${method} ${matcher}`,
        (middlewares?.[0] as { policies?: unknown }).policies,
      ]
    )

    expect(asked).toEqual([
      ["GET /admin/content/images", [{ resource: "file", operation: "read" }]],
      [
        "POST /admin/content/images",
        [{ resource: "file", operation: "create" }],
      ],
      [
        "GET /admin/content/images/:id",
        [{ resource: "file", operation: "read" }],
      ],
      [
        "POST /admin/content/images/:id",
        [{ resource: "file", operation: "update" }],
      ],
      [
        "DELETE /admin/content/images/:id",
        [{ resource: "file", operation: "delete" }],
      ],
    ])
  })

  it("are checked before the file of an upload is read", () => {
    const upload = adminImagesMiddlewares.find(({ middlewares }) =>
      middlewares?.includes(readUpload)
    )

    expect(upload?.middlewares?.indexOf(readUpload)).toBe(1)
  })
})
