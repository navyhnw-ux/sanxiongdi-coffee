import { parseGrams } from "./staff-view";

type Attribute = { min: number; max: number; step: number };
type Input = { lot: string; location: string; grams: string };
type Balance = { lotId: string; locationId: string; available: number };

export function validScore(raw: string | undefined, attr: Attribute) {
  if (!raw || !/^-?\d+(?:\.\d+)?$/.test(raw.trim())) return false;
  const score = Number(raw);
  if (!Number.isFinite(score) || score < attr.min || score > attr.max || !(attr.step > 0)) return false;
  const steps = (score - attr.min) / attr.step;
  return Math.abs(steps - Math.round(steps)) < 1e-7;
}

export function stepScore(raw: string | undefined, attr: Attribute, direction: 1 | -1) {
  if (!raw?.trim()) return String(attr.min);
  if (!validScore(raw, attr)) return raw;
  const next = Number((Number(raw) + direction * attr.step).toFixed(8));
  return validScore(String(next), attr) ? String(next) : raw;
}

export function roastPreview(net: number, output: string) {
  const drop = parseGrams(output);
  if (!drop || net <= 0 || drop > net) return null;
  return { grams: net - drop, percent: ((net - drop) / net * 100).toFixed(1) };
}

export function planOverview(lines: Input[], balances: Balance[]) {
  const grams = lines.reduce((total, line) => total + (parseGrams(line.grams) ?? 0), 0);
  const over = lines.map(line => {
    if (!line.lot || !line.location) return false;
    const combined = lines.filter(item => item.lot === line.lot && item.location === line.location)
      .reduce((total, item) => total + (parseGrams(item.grams) ?? 0), 0);
    const available = balances.find(b => b.lotId === line.lot && b.locationId === line.location)?.available;
    return available === undefined || combined > available;
  });
  return { grams, over };
}
