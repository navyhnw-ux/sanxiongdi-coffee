import { Button, Input, Text, View } from "@tarojs/components";
import Taro, { useRouter } from "@tarojs/taro";
import { useEffect, useRef, useState } from "react";
import { api, newIdempotencyKey, type AddressItem } from "../../services/api";

const fields = [
  ["name", "收件人"],
  ["phone", "手机号"],
  ["province", "省份"],
  ["city", "城市"],
  ["district", "区县"],
  ["detail", "详细地址"],
] as const;

type Draft = Record<(typeof fields)[number][0], string> & { isDefault: boolean };

const empty: Draft = {
  name: "",
  phone: "",
  province: "",
  city: "",
  district: "",
  detail: "",
  isDefault: true,
};

export default function AddressEditPage() {
  const router = useRouter();
  const addressId = router.params.id ?? "";
  const idempotencyKey = useRef(newIdempotencyKey("addr"));
  const [draft, setDraft] = useState<Draft>(empty);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!addressId) return;
    void api<{ items: AddressItem[] }>("/api/mp/v1/addresses").then((value) => {
      const current = value.items.find((item) => item.id === addressId);
      if (!current) {
        setError("找不到地址");
        return;
      }
      setDraft({
        name: current.name,
        phone: current.phone,
        province: current.province,
        city: current.city,
        district: current.district,
        detail: current.detail,
        isDefault: current.isDefault,
      });
    });
  }, [addressId]);

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const path = addressId ? `/api/mp/v1/addresses/${addressId}` : "/api/mp/v1/addresses";
      await api(path, {
        method: addressId ? "PUT" : "POST",
        idempotencyKey: idempotencyKey.current,
        data: draft,
      });
      Taro.navigateBack();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <View className="page">
      <Text className="h1">{addressId ? "编辑地址" : "新增地址"}</Text>
      {fields.map(([key, label]) => (
        <View key={key}>
          <Text className="field-label">{label}</Text>
          <Input
            className="input"
            value={draft[key]}
            onInput={(event) => setDraft((prev) => ({ ...prev, [key]: event.detail.value }))}
          />
        </View>
      ))}
      <Button
        className={draft.isDefault ? "btn-secondary" : "btn-quiet"}
        onClick={() => setDraft((prev) => ({ ...prev, isDefault: !prev.isDefault }))}
      >
        {draft.isDefault ? "默认地址" : "设为默认"}
      </Button>
      {error ? <Text className="error">{error}</Text> : null}
      <Button className="btn" {...(saving ? { disabled: true, loading: true } : {})} onClick={() => void save()}>
        {saving ? "保存中" : "保存"}
      </Button>
    </View>
  );
}
