const { availableParallelism } = require("node:os")

/**
 * How many test files run at the same time. Each worker of the browser tests
 * has a store, a storefront and a browser of its own, so it gets four threads.
 */
module.exports = Math.min(4, Math.floor(availableParallelism() / 4)) || 1
