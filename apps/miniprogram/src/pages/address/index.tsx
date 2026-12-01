import { Button, Text, View } from "@tarojs/components";
import Taro, { useDidShow } from "@tarojs/taro";
import { useState } from "react";
import { Empty } from "../../components/ui";
import { api, type AddressItem } from "../../services/api";
import { loadSession } from "../../services/session";

export default function AddressPage() {
  const [items, setItems] = useState<AddressItem[]>([]);
  const [error, setError] = useState("");

  async function load() {
    if (!loadSession()) {
      Taro.switchTab({ url: "/pages/mine/index" });
      return;
    }
    try {
      const value = await api<{ items: AddressItem[] }>("/api/mp/v1/addresses");
      setItems(value.items);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "地址加载失败");
    }
  }

  useDidShow(() => {
    void load();
  });

  return (
    <View className="page">
      <Text className="h1">收货地址</Text>
      {error ? <Text className="error">{error}</Text> : null}
      {items.length === 0 ? <Empty title="还没有地址" /> : null}
      {items.map((item) => (
        <View
          className="card"
          key={item.id}
          onClick={() => Taro.navigateTo({ url: `/pages/address-edit/index?id=${item.id}` })}
        >
          <Text className="card-title">
            {item.name} {item.isDefault ? "默认" : ""}
          </Text>
          <Text className="muted">{item.phone}</Text>
          <Text>
            {item.province}
            {item.city}
            {item.district}
            {item.detail}
          </Text>
        </View>
      ))}
      <Button className="btn" onClick={() => Taro.navigateTo({ url: "/pages/address-edit/index" })}>
        新增地址
      </Button>
    </View>
  );
}
