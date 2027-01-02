import { adminFormMessagesMiddlewares } from "../../admin/content/form-messages/middlewares"

// Medusa's roles and permissions are a licensed feature, so the API tests run
// without them. This compares what the routes ask Medusa to check.
describe("the permissions of the routes for form messages", () => {
  it("are Medusa's own on customers, and checked before anything else", () => {
    const asked = adminFormMessagesMiddlewares.map(
      ({ method, matcher, middlewares }) => [
        `${method} ${matcher}`,
        (middlewares?.[0] as { policies?: unknown }).policies,
      ]
    )

    expect(asked).toEqual([
      [
        "GET /admin/content/form-messages",
        [{ resource: "customer", operation: "read" }],
      ],
      [
        "GET /admin/content/form-messages/:id",
        [{ resource: "customer", operation: "read" }],
      ],
      [
        "POST /admin/content/form-messages/batch",
        [{ resource: "customer", operation: "delete" }],
      ],
      [
        "DELETE /admin/content/form-messages/:id",
        [{ resource: "customer", operation: "delete" }],
      ],
    ])
  })
})
