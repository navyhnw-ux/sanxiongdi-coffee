import { create } from "qrcode";

type LabelInput = { code: string; storefront?: string; batch: string; product?: string };

function escapeText(value: string) {
  return value.replace(/[&<>"']/g, (character) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character] ?? character);
}

function fittingText(value: string, max: number) {
  const characters = Array.from(value.trim());
  return escapeText(characters.length > max ? characters.slice(0, max - 1).join("") + "…" : characters.join(""));
}

export function makeTraceLabel({ code, storefront, batch, product }: LabelInput) {
  if (!/^[A-Za-z0-9_-]{22,32}$/.test(code)) throw new Error("追溯码格式无效");
  if (storefront !== undefined && !/^[A-Za-z0-9_-]{1,96}$/.test(storefront)) throw new Error("店铺编号无效");
  const qrText = storefront ? `v3.${storefront}.${code}` : code;
  const { modules } = create(qrText, { errorCorrectionLevel: "M" });
  const modulesWithMargin = modules.size + 8;
  const squares: string[] = [];
  for (let row = 0; row < modules.size; row += 1) {
    for (let column = 0; column < modules.size; column += 1) {
      if (modules.get(row, column)) squares.push(`M${column + 4} ${row + 4}h1v1h-1z`);
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="60mm" height="40mm" viewBox="0 0 420 280" role="img">
  <title>三兄弟咖啡批次追溯标签</title>
  <rect width="420" height="280" fill="white"/>
  <g fill="#171510" font-family="system-ui, sans-serif">
    <text x="24" y="40" font-size="22" font-weight="700">三兄弟咖啡</text>
    <text x="24" y="70" font-size="16">${fittingText(product || "批次追溯", 22)}</text>
    <svg x="14" y="83" width="168" height="168" viewBox="0 0 ${modulesWithMargin} ${modulesWithMargin}" shape-rendering="crispEdges">
      <path d="${squares.join("")}"/>
    </svg>
    <text x="193" y="122" font-size="15">批次</text>
    <text x="193" y="148" font-size="16" font-weight="600">${fittingText(batch, 13)}</text>
    <text x="193" y="184" font-size="14">在小程序追溯页扫码</text>
    <text x="193" y="213" font-size="11" font-family="monospace">${code}</text>
    ${storefront ? `<text x="193" y="237" font-size="11">店铺 ${fittingText(storefront, 21)}</text>` : ""}
  </g>
</svg>`;
}
