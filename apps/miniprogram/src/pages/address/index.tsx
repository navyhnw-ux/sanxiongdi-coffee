import { Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { Empty, PageHeading } from "../../components/ui";
import { api, type AddressItem } from "../../services/api";
import { loadSession } from "../../services/session";

export default function AddressPage() {
  const [items, setItems] = useState<AddressItem[]>([]);
  const [error, setError] = useState("");

  useDidShow(() => {
    if (!loadSession()) {
      Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
    void api<{ items: AddressItem[] }>("/api/mp/v1/addresses")
      .then((value) => {
        setItems(value.items);
        setError("");
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "地址加载失败");
      });
  });

  return (
    <View className="page">
      <PageHeading kicker="地址" title="收货地址" />
      {error ? <Text className="error">{error}</Text> : null}
      {items.length === 0 ? <Empty title="还没有地址" /> : null}
      {items.map((item) => (
        <View className="line" key={item.id} onClick={() => Taro.navigateTo({ url: `/pages/address-edit/index?id=${item.id}` })}>
          <View className="line-copy">
            <Text className="line-name">
              {item.name}
              {item.isDefault ? " · 默认" : ""}
            </Text>
            <Text className="muted">{item.phone}</Text>
            <Text className="muted">
              {item.province}
              {item.city}
              {item.district}
              {item.detail}
            </Text>
          </View>
          <Text className="chev">›</Text>
        </View>
      ))}
      <Text className="text-link" onClick={() => Taro.navigateTo({ url: "/pages/address-edit/index" })}>
        新增地址
      </Text>
    </View>
  );
}
