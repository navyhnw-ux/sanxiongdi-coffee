import { Button, Image, Text, View } from "@tarojs/components";
import { useState, type ReactNode } from "react";
import { offerLabel, officialPriceText, type ShelfRow } from "../domain/brand-shelf";
import { productFrames } from "../domain/product-media";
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
      <Text className="visual-note">品牌视觉示意，非实拍，非真实豆色</Text>
    </View>
  );
}

export function Packshot({ productKey }: { productKey: string }) {
  const src = productFrames(productKey)[0]?.src;
  return src ? <Image className="bag-photo" src={src} mode="aspectFill" />
    : <View className="bag-photo bag-fallback"><Text>{productKey === "blind_box" ? "18 g × 4" : "咖啡"}</Text></View>;
}

export function VisualSet({ productKey = "" }: { productKey?: string }) {
  const [index, setIndex] = useState(0);
  const frames = productFrames(productKey).filter(frame => frame.src);
  const frame = frames[index] ?? frames[0];
  if (!frame?.src) return productKey === "blind_box"
    ? <View className="mystery-art"><Text>随机风味盲盒</Text><Text className="mystery-weight">18 g × 4</Text><Text>共 72 g</Text></View>
    : null;
  return <View className="photo-book">
    <Image className="bean-hero" mode="aspectFit" src={frame.src} />
    <View className="book-index">
      {frames.map((item, i) => <Button key={item.slot} className={"book-tab" + (item === frame ? " chosen" : "")}
        onClick={() => setIndex(i)}>{item.label}</Button>)}
      <Text className="book-count">{index + 1} / {frames.length} · 示意</Text>
    </View>
  </View>;
}

export function ServerPrice({ text, large = false }: { text?: string; large?: boolean }) {
  if (!text) return null;
  return <Text className={large ? "price price-lg" : "price"}>{text}</Text>;
}

export function Stock({ value }: { value?: Availability }) {
  if (value === "in_stock") return <Text className="muted">有可售库存</Text>;
  if (value === "out_of_stock") return <Text className="warning">暂时没有可售库存</Text>;
  return <Text className="muted">可售库存待确认</Text>;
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
    return `${origin.country}，${origin.region}`;
  }
  return origin.country || origin.region;
}

export function shelfPrice(row: ShelfRow): { amount: string; note?: string } {
  if (row.hidePrice) return { amount: "专属价格不对应当前账号" };
  if (row.serverPriceText) return { amount: row.serverPriceText, note: "以服务端报价为准" };
  if (row.officialPrices.length === 1) return { amount: officialPriceText(row.officialPrices[0]), note: "官方菜单，未开售" };
  if (row.officialPrices.length > 1) return { amount: `${officialPriceText(row.officialPrices[0])} 起`, note: "官方菜单，未开售" };
  return { amount: "未定价" };
}

export function ShelfLine({ row, onClick }: { row: ShelfRow; onClick: () => void }) {
  const kind = row.kind === "blend" ? "拼配" : row.kind === "single" ? "单品" : row.kind === "blind_box" ? "盲盒" : "店铺";
  const price = shelfPrice(row);
  const cover = productFrames(row.id)[0]?.src;
  return (
    <View className="shelf-line" onClick={onClick}>
      <View className="visual visual-mini">
        {cover ? <Image className="visual-photo" mode="aspectFit" src={cover} lazyLoad /> : <Text className="visual-caption">{kind}</Text>}
        <Text className="visual-note visual-cover-note">示意</Text>
      </View>
      <View className="shelf-copy">
        <Text className="eyebrow">{row.purchaseBlock && (row.offer === "sellable" || row.offer === "server_extra") ? "暂不可购" : offerLabel(row.offer)}</Text>
        <Text className="shelf-name">{row.name}</Text>
        <Text className="muted">{row.roastLabel || "烘焙度待确认"}</Text>
        <Text className="price">{price.amount}</Text>
        {price.note ? <Text className="muted">{price.note}</Text> : null}
        {row.purchaseBlock ? <Text className="muted">{row.purchaseBlock}</Text> : null}
      </View>
      <Text className="chev">›</Text>
    </View>
  );
}

/** Editorial tile: the same pricing, visibility and navigation rules as ShelfLine. */
export function ShelfTile({ row, onClick, picked, onCompare, unverified }: {
  row: ShelfRow; onClick: () => void; picked?: boolean; onCompare?: () => void; unverified?: boolean;
}) {
  const kind = row.kind === "blend" ? "拼配" : row.kind === "single" ? "单品" : row.kind === "blind_box" ? "盲盒" : "店铺";
  const price = shelfPrice(row);
  const cover = productFrames(row.id)[0]?.src;
  const active = row.offer === "sellable" || row.offer === "server_extra";
  const status = unverified ? "库存待确认" : row.purchaseBlock && active ? "暂不可购" : offerLabel(row.offer);
  const priceCaption = row.hidePrice ? "" : row.serverPriceText ? "店铺报价" : row.officialPrices.length ? "参考价" : "";
  return (
    <View className="shelf-tile">
      <View className="shelf-tile-main" onClick={onClick}>
        <View className="tile-picture">
          {cover ? <Image className="tile-photo" src={cover} mode="aspectFill" lazyLoad /> : <View className="tile-no-photo"><Text>{kind}</Text><Text className="tile-caption">暂无包装图</Text></View>}
          {cover ? <Text className="tile-caption">包装示意</Text> : null}
        </View>
        <View className="tile-copy">
          <Text className="tile-name">{row.name.replace(/^(应季|经典|经济|精品) · /, "")}</Text>
          <Text className="tile-meta">{[row.roastLabel, ...row.flavors.slice(0, 2)].filter(Boolean).join(" / ") || "风味待确认"}</Text>
          <Text className="tile-price">{price.amount}<Text className="tile-caption-price">{priceCaption ? "  " + priceCaption : ""}</Text></Text>
          <Text className="tile-note">{kind} · {status}</Text>
          {row.purchaseBlock && active && !unverified ? <Text className="tile-note">{row.purchaseBlock}</Text> : null}
        </View>
      </View>
      {onCompare ? <Button className={picked ? "tile-compare tile-selected" : "tile-compare"} aria-label={row.name + (picked ? "取消对比" : "加入对比")} onClick={onCompare}>{picked ? "已选对比" : "加入对比"}</Button> : null}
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
