/** 金额展示文案只在服务端生成。客户端只渲染返回的字符串。 */

export function formatCnyMinor(minor: number): string {
  if (!Number.isInteger(minor)) {
    throw new Error("金额必须是整数分");
  }
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const yuan = Math.floor(abs / 100);
  const fen = String(abs % 100).padStart(2, "0");
  return `${sign}¥${yuan}.${fen}`;
}
