/// <reference types="jest" />
import { blockTypes } from "../../../definitions"
import { pictureOf, PICTURES } from "../block-pictures"

// Without one, a block would be offered as one of the store's own.
it("has a picture of every block that comes with the plugin", () => {
  expect(Object.keys(PICTURES).sort()).toEqual([...blockTypes.keys()].sort())
})

it("has none of a block of the store, whatever that is called", () => {
  expect(pictureOf("hero")).toBe(PICTURES.hero)
  expect(pictureOf("constructor")).toBeUndefined()
})
