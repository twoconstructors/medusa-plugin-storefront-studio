/// <reference types="jest" />
import { blockTypes } from "../../../definitions"
import { PICTURES } from "../block-pictures"

// Without one, a block would be offered as one of the store's own.
it("has a picture of every block that comes with the plugin", () => {
  expect(Object.keys(PICTURES).sort()).toEqual([...blockTypes.keys()].sort())
})
