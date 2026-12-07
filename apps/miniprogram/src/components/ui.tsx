import { Text, View } from "@tarojs/components";
import type { ReactNode } from "react";
import { offerLabel, officialPriceText, type ShelfRow } from "../domain/brand-shelf";
import type { Availability } from "../services/api";

export function PageHeading({ kicker, title, body }: { kicker: string; title: string; body?: string }) {
  return (
    <View>
      <Text className="eyebrow">{kicker}</Text>
      <Text className="page-title">{title}</Text>
      {body ? <Text className="muted">{body}</Text> : null}
    </View>
  );
}

export function DemoBadge({ label }: { label?: string }) {
  return <Text className="badge">{label || "三兄弟咖啡"}</Text>;
}

export function PhotoFrame({
  tall = false,
  title,
  subtitle,
}: {
  tall?: boolean;
  title?: string;
  subtitle?: string;
  tone?: "origin" | "roast" | "blend";
}) {
  return (
    <View className={`visual${tall ? " visual-hero" : ""}`}>
      <Text className="visual-caption">{title || "三兄弟咖啡"}</Text>
      {subtitle ? <Text className="visual-note">{subtitle}</Text> : null}
      <Text className="visual-note">品牌视觉示意 · 非实拍 · 非真实豆色</Text>
    </View>
  );
}

const VISUALS = [
  ["pack", "包装"],
  ["roast", "熟豆"],
  ["cup", "杯测"],
] as const;

export function VisualSet() {
  return (
    <View className="visual-set">
      {VISUALS.map(([key, caption]) => (
        <View className="visual" key={key}>
          <Text className="visual-caption">{caption}</Text>
          <Text className="visual-note">示意 · 非实拍</Text>
        </View>
      ))}
    </View>
  );
}

export function ServerPrice({ text, large = false }: { text?: string; large?: boolean }) {
  if (!text) return null;
  return <Text className={large ? "price price-lg" : "price"}>{text}</Text>;
}

export function Stock({ value }: { value?: Availability }) {
  if (value === "in_stock") return <Text className="muted">有可售库存</Text>;
  if (value === "out_of_stock") return <Text className="warning">暂时没有可售库存</Text>;
  return <Text className="muted">库存以结算时的服务端结果为准</Text>;
}

export function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <View className="field">
      <Text className="field-label">{label}</Text>
      <Text className="field-value">{value?.trim() ? value : "待确认"}</Text>
    </View>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View className="empty">
      <Text className="empty-title">{title}</Text>
      {body ? <Text className="muted">{body}</Text> : null}
    </View>
  );
}

export function Quiet({ children }: { children: ReactNode }) {
  return <Text className="muted">{children}</Text>;
}

export function originText(origin?: { country?: string; region?: string }): string | undefined {
  if (!origin?.country && !origin?.region) return undefined;
  if (origin.country && origin.region && origin.region !== origin.country) {
    return `${origin.country} · ${origin.region}`;
  }
  return origin.country || origin.region;
}

export function shelfPrice(row: ShelfRow): string {
  if (row.hidePrice) return "专属价格不对应当前账号";
  if (row.serverPriceText) return row.serverPriceText;
  if (row.officialPrices.length === 1) return `${officialPriceText(row.officialPrices[0])} · 官方菜单 · 未开售`;
  if (row.officialPrices.length > 1) return `${officialPriceText(row.officialPrices[0])} 起 · 官方菜单 · 未开售`;
  return "未定价";
}

export function ShelfLine({ row, onClick }: { row: ShelfRow; onClick: () => void }) {
  const kind = row.kind === "blend" ? "拼配" : row.kind === "single" ? "单品" : row.kind === "blind_box" ? "盲盒" : "店铺";
  return (
    <View className="shelf-line" onClick={onClick}>
      <View className="visual visual-mini">
        <Text className="visual-caption">{kind}</Text>
        <Text className="visual-note">示意</Text>
      </View>
      <View className="shelf-copy">
        <Text className="eyebrow">{offerLabel(row.offer)}</Text>
        <Text className="shelf-name">{row.name}</Text>
        <Text className="muted">{row.roastLabel || "烘焙度待确认"}</Text>
        <Text className="price">{shelfPrice(row)}</Text>
      </View>
      <Text className="chev">›</Text>
    </View>
  );
}

export function openShelf(row: ShelfRow): string {
  const shelf = encodeURIComponent(row.id);
  if (row.serverProductId && !row.hidePrice && (row.offer === "sellable" || row.offer === "server_extra")) {
    return `/pages/product/index?id=${encodeURIComponent(row.serverProductId)}&shelf=${shelf}`;
  }
  return `/pages/product/index?shelf=${shelf}`;
}
