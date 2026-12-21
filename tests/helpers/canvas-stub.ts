/**
 * jsdom has no canvas, and VexFlow measures glyphs through one. This stub returns plausible, deterministic
 * text metrics so VexFlow can lay out and draw without logging "Not implemented" for every glyph.
 * Layout produced with it is NOT pixel-accurate: tests using it check structure, never exact positions.
 */
export function installCanvasStub(): void {
  const metrics = (text: string) => {
    const width = Math.max(4, text.length * 8)
    return {
      width,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: width,
      actualBoundingBoxAscent: 20,
      actualBoundingBoxDescent: 0,
      fontBoundingBoxAscent: 20,
      fontBoundingBoxDescent: 5,
    }
  }
  const context = {
    font: '',
    measureText: (text: string) => metrics(text),
  }
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => context,
  })
}
