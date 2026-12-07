/** 分转人民币展示。不在客户端改价。 */
export function formatCnyMinor(minor: number): string {
  if (!Number.isInteger(minor)) return "";
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  const yuan = Math.floor(abs / 100);
  const fen = String(abs % 100).padStart(2, "0");
  return `${sign}¥${yuan}.${fen}`;
}
