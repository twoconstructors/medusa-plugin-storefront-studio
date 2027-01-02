type Table = {
  create(data: object[]): Promise<{ id: string }[]>
  create(data: object): Promise<{ id: string }>
  update(data: object): Promise<unknown>
}

/**
 * Medusa's services for the tables of the plugin, by the model's name without
 * `StorefrontStudio`. For what a test needs that no route makes: the service of the
 * plugin refuses the methods that Medusa generates for it.
 */
export const rowsOf = (service: object, model: string): Table =>
  (service as { __container__: Record<string, Table> }).__container__[
    `storefrontStudio${model}Service`
  ]

/** The columns that every version has, for one without blocks. */
export const NO_IDS = { entry_ids: [], block_ids: [] }
