import { Text, View } from "@tarojs/components";
import type { ReactNode } from "react";
import type { Availability } from "../services/api";

export function DemoBadge({ label }: { label?: string }) {
  return <Text className="badge"><Text className="badge-dot">●</Text> {label || "三兄弟咖啡 · 自家烘焙"}</Text>;
}

export function PhotoFrame({
  tall = false,
  title,
  subtitle,
  tone = "origin",
}: {
  tall?: boolean;
  title?: string;
  subtitle?: string;
  tone?: "origin" | "roast" | "blend";
}) {
  return (
    <View className={`frame frame-${tone}${tall ? " frame-tall" : ""}`}>
      <View className="frame-art">
        <View className="frame-orbit frame-orbit-one" />
        <View className="frame-orbit frame-orbit-two" />
        <View className="frame-bean"><View className="bean-cut" /></View>
        <Text className="frame-index">THREE BROTHERS · COFFEE</Text>
      </View>
      <View className="frame-caption">
        <Text className="frame-label">{title || "小批次 · 新鲜烘焙"}</Text>
        {subtitle ? <Text className="frame-subtitle">{subtitle}</Text> : null}
      </View>
      <Text className="frame-note">品牌视觉示意 · 实物图待补</Text>
    </View>
  );
}

export function ServerPrice({ text, large = false }: { text?: string; large?: boolean }) {
  if (!text) return null;
  return <Text className={large ? "price price-lg" : "price"}>{text}</Text>;
}

export function Stock({ value }: { value?: Availability }) {
  if (value === "in_stock") return <Text className="stock">有货</Text>;
  if (value === "out_of_stock") return <Text className="stock no">缺货</Text>;
  return null;
}

export function Field({ label, value }: { label: string; value?: string | null }) {
  if (!value) return null;
  return (
    <View className="field">
      <Text className="field-label">{label}</Text>
      <Text className="field-value">{value}</Text>
    </View>
  );
}

export function Empty({ title, body }: { title: string; body?: string }) {
  return (
    <View className="empty">
      <Text className="empty-mark">—</Text>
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
