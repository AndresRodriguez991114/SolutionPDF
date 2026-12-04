import { describe, expect, it } from "vitest";

import { annotationFontSizePx, highlightSearchText } from "./PdfViewer";

describe("highlightSearchText", () => {
  it("does not mark text inside escaped HTML entities", () => {
    expect(highlightSearchText("A & B", "amp")).toBe("A &amp; B");
  });

  it("marks matches and escapes the surrounding text", () => {
    expect(highlightSearchText("<a> y <A>", "a")).toBe(
      '&lt;<mark class="pdf-search-highlight">a</mark>&gt; y &lt;<mark class="pdf-search-highlight">A</mark>&gt;'
    );
  });

  it("finds queries that contain characters escaped in HTML", () => {
    expect(highlightSearchText("Tom & Jerry", "& J")).toBe(
      'Tom <mark class="pdf-search-highlight">&amp; J</mark>erry'
    );
  });
});

describe("annotationFontSizePx", () => {
  it("scales with zoom like the page itself", () => {
    const page = { width: 612, height: 792 };
    const atNormalZoom = annotationFontSizePx(0.02, page, 750);
    expect(annotationFontSizePx(0.02, page, 1125)).toBeCloseTo(atNormalZoom * 1.5);
  });

  it("matches the size drawn into the PDF", () => {
    // 0.02 × 792 × 0.82 ≈ 12.99 pt, a 750 px para 612 pt de ancho.
    expect(annotationFontSizePx(0.02, { width: 612, height: 792 }, 750)).toBeCloseTo(12.9888 * (750 / 612));
  });
});
