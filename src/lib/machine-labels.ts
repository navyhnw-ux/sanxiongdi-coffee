import type { QualityTone } from "@/components/ui/status-badge";
import type {
  MachineConnectMode,
  MachineSupportStatus,
} from "@/domain/machine-registry";
import type { HbVariant } from "@/domain/hb-tc4";

export const MACHINE_SUPPORT_STATUS_LABEL: Record<MachineSupportStatus, string> = {
  direct_read_supported: "已支持直连",
  registered_pending: "已登记待适配",
  curve_file_import: "可导入曲线文件",
};

export function machineSupportTone(status: MachineSupportStatus): QualityTone {
  switch (status) {
    case "direct_read_supported":
      return "ok";
    case "curve_file_import":
      return "neutral";
    case "registered_pending":
      return "warning";
    default:
      return "neutral";
  }
}

export const MACHINE_CONNECT_MODE_LABEL: Record<MachineConnectMode, string> = {
  usb_serial: "USB 串口",
  usb_vendor: "厂商专用 USB",
  bluetooth_serial: "Bluetooth 串口",
  wifi_serial: "Wi-Fi 串口",
  ethernet: "Ethernet",
  phidget_usb: "Phidget USB",
  modbus_tcp: "Modbus TCP",
  file_import_only: "仅文件导入",
};

export const HB_VARIANT_LABEL: Record<HbVariant, string> = {
  model_s: "Model S（M2S/M6S/L2S/L6S）",
  standard: "Standard（M2/M6/L2/L6）",
};

export const CONNECTION_STATE_LABEL = {
  disconnected: "未连接",
  unsupported: "浏览器不支持 Web Serial",
  connecting: "连接中",
  connected: "已连接",
  simulator: "模拟器（演示数据）",
  error: "连接错误",
  protocol_unconfirmed: "协议待真机确认",
} as const;
