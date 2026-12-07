"use client";

import { TabletGate } from "@/components/tablet/tablet-session";
import { TabletStockDesk } from "@/components/tablet/tablet-stock-desk";

export default function TabletStockPage() {
  return (
    <TabletGate>
      <TabletStockDesk />
    </TabletGate>
  );
}
