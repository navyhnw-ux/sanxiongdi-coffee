import { mpErr, mpOk, type MpResult } from "./types";

export type AddressInput = {
  name: string;
  phone: string;
  province: string;
  city: string;
  district: string;
  detail: string;
  isDefault: boolean;
};

function text(value: unknown, label: string, max: number): MpResult<string> {
  if (typeof value !== "string") return mpErr("INVALID_INPUT", `请填写${label}`);
  const trimmed = value.trim();
  if (!trimmed) return mpErr("INVALID_INPUT", `请填写${label}`);
  if (trimmed.length > max) return mpErr("INVALID_INPUT", `${label}过长`);
  return mpOk(trimmed);
}

export function parseAddressInput(body: unknown): MpResult<AddressInput> {
  if (!body || typeof body !== "object") {
    return mpErr("INVALID_INPUT", "地址格式不正确");
  }
  const raw = body as Record<string, unknown>;
  const name = text(raw.name, "收件人", 40);
  if (!name.ok) return name;
  const phone = text(raw.phone, "手机号", 20);
  if (!phone.ok) return phone;
  if (!/^1\d{10}$/.test(phone.value)) {
    return mpErr("INVALID_INPUT", "请填写 11 位手机号");
  }
  const province = text(raw.province, "省份", 20);
  if (!province.ok) return province;
  const city = text(raw.city, "城市", 20);
  if (!city.ok) return city;
  const district = text(raw.district, "区县", 20);
  if (!district.ok) return district;
  const detail = text(raw.detail, "详细地址", 80);
  if (!detail.ok) return detail;
  return mpOk({
    name: name.value,
    phone: phone.value,
    province: province.value,
    city: city.value,
    district: district.value,
    detail: detail.value,
    isDefault: raw.isDefault === true,
  });
}

export function parseIdempotencyKey(header: string | null): MpResult<string> {
  const key = header?.trim() ?? "";
  if (!key) return mpErr("INVALID_INPUT", "缺少 Idempotency-Key");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) {
    return mpErr("INVALID_INPUT", "Idempotency-Key 格式不正确");
  }
  return mpOk(key);
}
