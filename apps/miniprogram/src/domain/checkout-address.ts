import type { AddressItem } from "../services/api";

export type DeliveryChoice = { scope: string; id: string };

// Only look up the ID in the current account's fresh address book.
// A removed selection requires a new explicit choice, never a silent redirect.
export function deliveryAddress(items: AddressItem[], scope: string, choice: DeliveryChoice | null) {
  if (choice?.scope === scope) return items.find(item => item.id === choice.id) ?? null;
  return items.find(item => item.isDefault) ?? items[0] ?? null;
}
