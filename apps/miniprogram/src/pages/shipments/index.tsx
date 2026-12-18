import { Text, View } from "@tarojs/components";
import { useRouter } from "@tarojs/taro";
import { useEffect, useState } from "react";
import { Empty, PageHeading } from "../../components/ui";
import { api } from "../../services/api";

type Shipment = {
  shipmentId: string;
  postedAt?: string;
  carrier?: string;
  trackingNo?: string;
  status?: string;
};

export default function ShipmentsPage() {
  const router = useRouter();
  const orderId = router.params.id ?? "";
  const [items, setItems] = useState<Shipment[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!orderId) return;
    void api<{ items: Shipment[] }>(`/api/mp/v1/orders/${orderId}/shipments`)
      .then((value) => setItems(value.items))
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "物流加载失败");
      });
  }, [orderId]);

  return (
    <View className="page">
      <PageHeading kicker="物流" title="发货记录" body="只显示承运商和运单号。没有记录就还没发货。" />
      {error ? <Text className="error">{error}</Text> : null}
      {items.length === 0 && !error ? (
        <Empty title="尚未发货" body="商家确认并出库后，这里才会出现承运商和运单号。到店自提还没有单独状态，不能在这里确认取货。" />
      ) : null}
      {items.map((item) => (
        <View className="line" key={item.shipmentId}>
          {item.carrier ? <Text>{item.carrier}</Text> : null}
          {item.trackingNo ? <Text>{item.trackingNo}</Text> : null}
          {item.postedAt ? <Text className="muted">{item.postedAt}</Text> : null}
        </View>
      ))}
    </View>
  );
}
