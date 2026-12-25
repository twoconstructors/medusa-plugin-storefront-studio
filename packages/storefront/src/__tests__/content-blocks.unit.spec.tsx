import { renderToStaticMarkup } from "react-dom/server"
import { ContentBlocks, type BlockComponents } from "../content-blocks.js"
import type { Block, HeroFields } from "../types.js"

const Hero = ({ id, type, fields }: Block<HeroFields>) => (
  <h1 id={id} className={type}>
    {fields.heading}
  </h1>
)

const render = (blocks: Block[], components: BlockComponents) =>
  renderToStaticMarkup(<ContentBlocks blocks={blocks} components={components} />)

const hero = (id: string) => ({ id, type: "hero", fields: { heading: id } })

describe("ContentBlocks", () => {
  it("renders each block with the component of its type, in order", () => {
    const Quote = ({ fields }: Block<{ text: string }>) => <q>{fields.text}</q>
    expect(
      render(
        [hero("a"), { id: "b", type: "quote", fields: { text: "c" } }, hero("d")],
        { hero: Hero, quote: Quote }
      )
    ).toBe('<h1 id="a" class="hero">a</h1><q>c</q><h1 id="d" class="hero">d</h1>')
  })

  it.each(["unknown", "constructor", "toString"])(
    "leaves out a block of type %s, which has no component",
    (type) => {
      expect(
        render([{ id: "a", type, fields: {} }, hero("b")], { hero: Hero })
      ).toBe('<h1 id="b" class="hero">b</h1>')
    }
  )
})
