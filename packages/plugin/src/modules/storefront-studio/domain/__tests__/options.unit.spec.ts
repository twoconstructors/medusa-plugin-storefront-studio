import { parseOptions } from "../options"

const latvian = { code: "lv-LV", name: "Latvian (Latvia)" }
const shop = { name: "Shop", url: "https://shop.example" }

/** The option with one storefront that has these keys as well. */
const withStorefront = (keys: object) => ({
  storefronts: [{ ...shop, ...keys }],
})

describe("parseOptions", () => {
  it("needs none", () => {
    const none = {
      defaultLocale: null,
      extraLocales: [],
      storefronts: [],
      menus: [
        { role: "header", name: "Header" },
        { role: "footer", name: "Footer" },
      ],
      paths: {
        page: "/:slug",
        post: "/blog/:slug",
        post_category: "/blog/categories/:slug",
        product: "/products/:handle",
        collection: "/collections/:handle",
        category: "/categories/:handle",
      },
      forms: { maxPerHour: 60, keepDays: null, notifications: null },
      updateCheck: true,
    }
    expect(parseOptions()).toEqual(none)
    expect(
      parseOptions({
        defaultLocale: null,
        extraLocales: null,
        storefronts: null,
        menus: null,
        formNotifications: null,
        forms: null,
        updateCheck: null,
      })
    ).toEqual(none)
  })

  it("returns codes in Medusa's form, without the keys that Medusa adds", () => {
    expect(
      parseOptions({
        defaultLocale: "en-us",
        extraLocales: [{ code: "LV-lv", name: " Latvian (Latvia) " }],
        database: {},
      })
    ).toMatchObject({ defaultLocale: "en-US", extraLocales: [latvian] })
  })

  it("takes the places of menus, also none", () => {
    const menus = [{ role: "main-2", name: " Main " }]
    expect(parseOptions({ menus }).menus).toEqual([
      { role: "main-2", name: "Main" },
    ])
    expect(parseOptions({ menus: [] }).menus).toEqual([])
  })

  it.each([
    ["menus", {}],
    ["menus[0]", ["header"]],
    ["menus[0].role", [{ name: "Header" }]],
    ["menus[0].role", [{ role: "Header", name: "Header" }]],
    ["menus[0].role", [{ role: "menu:header", name: "Header" }]],
    ["menus[0].name", [{ role: "header" }]],
    ["menus[0].label", [{ role: "header", name: "Header", label: "x" }]],
    [
      "menus[1].role",
      [
        { role: "header", name: "Header" },
        { role: "header", name: "Again" },
      ],
    ],
  ])("refuses %s of %j", (path, menus) => {
    expect(() => parseOptions({ menus })).toThrow(`The option "${path}"`)
  })

  it("asks npm for a newer version unless it is switched off", () => {
    expect(parseOptions({ updateCheck: true }).updateCheck).toBe(true)
    expect(parseOptions({ updateCheck: false }).updateCheck).toBe(false)
    for (const updateCheck of ["false", 0, {}]) {
      expect(() => parseOptions({ updateCheck })).toThrow(
        'The option "updateCheck"'
      )
    }
  })

  it("takes a limit for contact forms, and how long messages are kept", () => {
    for (const maxPerHour of [0, 5]) {
      expect(parseOptions({ forms: { maxPerHour } }).forms).toEqual({
        maxPerHour,
        keepDays: null,
        notifications: null,
      })
    }
    for (const keepDays of [1, 365, null]) {
      expect(parseOptions({ forms: { keepDays } }).forms).toEqual({
        maxPerHour: 60,
        keepDays,
        notifications: null,
      })
    }
  })

  it.each([
    ["forms", 60],
    ["forms.maxPerHour", { maxPerHour: "60" }],
    ["forms.maxPerHour", { maxPerHour: -1 }],
    ["forms.maxPerHour", { maxPerHour: 1.5 }],
    ["forms.maxPerHour", { maxPerHour: Infinity }],
    ["forms.maxPerDay", { maxPerDay: 60 }],
    ["forms.keepDays", { keepDays: "30" }],
    ["forms.keepDays", { keepDays: 0 }],
    ["forms.keepDays", { keepDays: -1 }],
    ["forms.keepDays", { keepDays: 1.5 }],
    ["forms.keepDays", { keepDays: 36_501 }],
    ["forms.keepDays", { keepDays: false }],
    ["forms.notifications", { notifications: "shop@example.com" }],
    ["forms.notifications.to", { notifications: {} }],
    [
      "forms.notifications.cc",
      { notifications: { to: "shop@example.com", cc: "a@example.com" } },
    ],
  ])("refuses %s of %j", (path, forms) => {
    expect(() => parseOptions({ forms })).toThrow(`The option "${path}"`)
  })

  it("has the store's own paths, also for the products of its storefronts", () => {
    const { paths, storefronts } = parseOptions({
      ...withStorefront({}),
      paths: { page: "/pages/:slug", product: "/p/:handle", post: "/news/:slug" },
    })
    expect(paths).toEqual({
      page: "/pages/:slug",
      post: "/news/:slug",
      post_category: "/blog/categories/:slug",
      product: "/p/:handle",
      collection: "/collections/:handle",
      category: "/categories/:handle",
    })
    expect(storefronts[0]).toMatchObject({
      page_path: "/pages/:slug",
      product_path: "/p/:handle",
    })
  })

  it.each([
    ["paths", "/:slug"],
    ["paths.posts", { posts: "/blog/:slug" }],
    ["paths.post", { post: "/blog/:handle" }],
    ["paths.page", { page: "/:handle" }],
    ["paths.page", { page: "/pages" }],
    ["paths.product", { product: "/:country/products/:handle" }],
    ["paths.category", { category: "categories/:handle" }],
  ])("refuses %s when it is wrong", (path, paths) => {
    expect(() => parseOptions({ paths })).toThrow(`The option "${path}"`)
  })

  it("names a template when the option for emails does not", () => {
    const to = "shop@example.com"
    const parse = (notifications: object) =>
      parseOptions({ forms: { notifications } }).forms.notifications
    expect(parse({ to: ` ${to} ` })).toEqual({
      to,
      template: "storefront-studio-form-message",
    })
    expect(parse({ to, template: "d-1" })).toEqual({ to, template: "d-1" })
  })

  it("still takes the old name of the option for emails, but not both", () => {
    const formNotifications = { to: "shop@example.com", template: "d-1" }
    for (const forms of [undefined, { notifications: null }]) {
      expect(
        parseOptions({ formNotifications, forms }).forms.notifications
      ).toEqual(formNotifications)
    }
    expect(
      parseOptions({ formNotifications, forms: { keepDays: 30 } }).forms
    ).toEqual({ maxPerHour: 60, keepDays: 30, notifications: formNotifications })
    expect(() =>
      parseOptions({
        formNotifications,
        forms: { notifications: formNotifications },
      })
    ).toThrow('The option "formNotifications"')
  })

  it("fills in what a storefront leaves out", () => {
    const { storefronts } = parseOptions({
      storefronts: [
        shop,
        {
          name: " Baltic Linen ",
          url: "https://balticlinen.example/lv",
          sales_channel_ids: ["sc_1", "sc_2", "sc_1"],
          preview_path: "/api/preview",
          product_path: "/shop/:handle",
        },
      ],
    })
    expect(storefronts).toEqual([
      {
        ...shop,
        sales_channel_ids: null,
        preview_path: "/preview",
        page_path: "/:slug",
        product_path: "/products/:handle",
      },
      {
        name: "Baltic Linen",
        url: "https://balticlinen.example/lv",
        sales_channel_ids: ["sc_1", "sc_2"],
        preview_path: "/api/preview",
        page_path: "/:slug",
        product_path: "/shop/:handle",
      },
    ])
  })

  it.each([
    "/:handle",
    "/p/:handle.html",
    "/p/linen-:handle/",
    "/:handle/reviews/:handle",
  ])("takes %s as where products are", (product_path) => {
    const { storefronts } = parseOptions(withStorefront({ product_path }))
    expect(storefronts[0]!.product_path).toBe(product_path)
  })

  it.each([
    ["https://shop.example/", "https://shop.example"],
    ["https://shop.example/lv/", "https://shop.example/lv"],
    ["HTTPS://Shop.Example/LV", "https://shop.example/LV"],
    ["http://localhost:8000", "http://localhost:8000"],
  ])("takes %s as %s, to add an address to", (url, expected) => {
    const { storefronts } = parseOptions(withStorefront({ url }))
    expect(storefronts[0]!.url).toBe(expected)
  })

  it.each([
    ["defaultLocale", { defaultLocale: "" }],
    ["defaultLocale", { defaultLocale: 5 }],
    ["defaultLocale", { defaultLocale: "en_US" }],
    ["defaultLocale", { defaultLocale: "original" }],
    ["extraLocales", { extraLocales: latvian }],
    ["extraLocales[0]", { extraLocales: ["lv-LV"] }],
    ["extraLocales[0].code", { extraLocales: [{ name: "Latvian" }] }],
    ["extraLocales[1].name", { extraLocales: [latvian, { code: "et-EE" }] }],
    ["extraLocales[0].name", { extraLocales: [{ code: "lv", name: " " }] }],
    [
      "extraLocales[1].code",
      { extraLocales: [latvian, { code: "lv-lv", name: "Again" }] },
    ],
    ["formNotifications", { formNotifications: "shop@example.com" }],
    ["formNotifications.to", { formNotifications: {} }],
    ["formNotifications.to", { formNotifications: { to: "shop" } }],
    [
      "formNotifications.to",
      { formNotifications: { to: ["shop@example.com"] } },
    ],
    [
      "formNotifications.template",
      { formNotifications: { to: "shop@example.com", template: " " } },
    ],
    [
      "formNotifications.cc",
      { formNotifications: { to: "shop@example.com", cc: "a@example.com" } },
    ],
    ["storefronts", { storefronts: shop }],
    ["storefronts", { storefronts: "https://shop.example" }],
    ["storefronts[0]", { storefronts: ["https://shop.example"] }],
    ["storefronts[1].name", { storefronts: [shop, { url: shop.url }] }],
    ["storefronts[0].name", withStorefront({ name: " " })],
    ["storefronts[0].name", withStorefront({ name: 5 })],
    ["storefronts[0].url", { storefronts: [{ name: "Shop" }] }],
    ...[
      5,
      "",
      "shop.example",
      "/lv",
      "ftp://shop.example",
      "javascript:alert(1)",
      "https:shop.example",
      "https://",
      "https://shop.example?",
      "https://shop.example/lv?a=b",
      "https://shop.example/#top",
      "https://anna@shop.example",
      "https://:secret@shop.example",
    ].map((url): [string, object] => [
      "storefronts[0].url",
      withStorefront({ url }),
    ]),
    ...["sc_1", [], [""], [5], {}].map((ids): [string, object] => [
      "storefronts[0].sales_channel_ids",
      withStorefront({ sales_channel_ids: ids }),
    ]),
    ...[
      5,
      "",
      "/",
      "preview",
      "//other.example",
      "/\\other.example",
      "https://other.example/preview",
      "/preview?a=b",
      "/preview#top",
      "/../preview",
      "/a/./preview",
      "/pre view",
    ].map((preview_path): [string, object] => [
      "storefronts[0].preview_path",
      withStorefront({ preview_path }),
    ]),
    ...[
      5,
      "",
      "/",
      ":handle",
      "products/:handle",
      "//other.example/:handle",
      "https://other.example/:handle",
      "/products?handle=:handle",
      "/products#:handle",
      "/../:handle",
      // Every product would have the same address.
      "/products",
      "/products/handle",
      // Nothing is filled in for these.
      "/products/:handler",
      "/products/:id",
      "/:country/products/:handle",
      "/[country]/products/:handle",
      "/{locale}/products/:handle",
      "/<locale>/products/:handle",
      "/*/:handle",
      "/products/:handle*",
      "/products/[handle]",
      // Half of one is no part of an address either.
      ...["[", "]", "{", "}", "<", ">"].map((sign) => `/a${sign}/:handle`),
    ].map((product_path): [string, object] => [
      "storefronts[0].product_path",
      withStorefront({ product_path }),
    ]),
    // Otherwise the storefront would be shown for all channels.
    [
      "storefronts[0].sales_channel_id",
      withStorefront({ sales_channel_id: "sc_1" }),
    ],
  ] as [string, Record<string, unknown>][])("names %s when it is malformed: %j", (name, options) => {
    expect(() => parseOptions(options)).toThrow(`The option "${name}" of`)
  })
})
