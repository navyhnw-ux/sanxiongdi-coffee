import { Text, View } from "@tarojs/components";
import type { ReactNode } from "react";
import type { Availability } from "../services/api";

export function DemoBanner({ label }: { label?: string }) {
  return (
    <View className="banner">
      <Text>{label || "演示数据"} · 不是在售库存</Text>
    </View>
  );
}

export function ServerPrice({ text }: { text?: string }) {
  if (!text) return null;
  return <Text className="price">{text}</Text>;
}

export function Stock({ value }: { value?: Availability }) {
  if (value === "in_stock") return <Text className="stock ok">有货</Text>;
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
      <Text className="empty-title">{title}</Text>
      {body ? <Text className="muted">{body}</Text> : null}
    </View>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <View className="notice">
      <Text>{children}</Text>
    </View>
  );
}

export function originText(origin?: { country?: string; region?: string }): string | undefined {
  if (!origin?.country && !origin?.region) return undefined;
  if (origin.country && origin.region && origin.region !== origin.country) {
    return `${origin.country} · ${origin.region}`;
  }
  return origin.country || origin.region;
}
