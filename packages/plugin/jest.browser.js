const { TestEnvironment } = require("jest-environment-jsdom");

/** What every browser has and jsdom has not, or not as Medusa's client needs it. */
const NODE = [
  "TextEncoder",
  "TextDecoder",
  "ReadableStream",
  "TransformStream",
  "fetch",
  "Headers",
  "Request",
  "Response",
  "AbortController",
  "AbortSignal",
];

/** For unit tests of hooks: `@jest-environment ./jest.browser.js` at the top of the file. */
module.exports = class extends TestEnvironment {
  async setup() {
    await super.setup();
    for (const name of NODE) {
      this.global[name] = globalThis[name];
    }
  }
};
