import assert from "node:assert/strict";
import { describe, it } from "node:test";

function channel(value: number): number {
  const ratio = value / 255;
  return ratio <= 0.03928 ? ratio / 12.92 : ((ratio + 0.055) / 1.055) ** 2.4;
}

function contrast(foreground: string, background: string): number {
  const lum = (hex: string) => {
    const color = Number.parseInt(hex.slice(1), 16);
    const red = channel((color >> 16) & 255);
    const green = channel((color >> 8) & 255);
    const blue = channel(color & 255);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const lighter = Math.max(lum(foreground), lum(background));
  const darker = Math.min(lum(foreground), lum(background));
  return (lighter + 0.05) / (darker + 0.05);
}

describe("miniprogram color tokens", () => {
  it("meets WCAG AA for the text pairs on the rice background", () => {
    const background = "#F7F5EF";
    assert.ok(contrast("#173F35", background) >= 4.5);
    assert.ok(contrast("#795548", background) >= 4.5);
    assert.ok(contrast("#202722", background) >= 4.5);
    assert.ok(contrast("#F7F5EF", "#173F35") >= 4.5);
    assert.ok(contrast("#9A3412", background) >= 4.5);
    assert.ok(contrast("#B7473C", background) >= 4.5);
  });
});
