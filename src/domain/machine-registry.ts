/**
 * 烘豆机适配器注册表：本轮仅 HB 直连可读；其余登记待适配。
 * 通用兜底：Artisan CSV / Cropster XLS 文件导入。
 */

export type MachineConnectMode =
  | "usb_serial"
  | "usb_vendor"
  | "bluetooth_serial"
  | "wifi_serial"
  | "ethernet"
  | "phidget_usb"
  | "modbus_tcp"
  | "file_import_only";

export type MachineSupportStatus =
  | "direct_read_supported"
  | "registered_pending"
  | "curve_file_import";

export type MachineCatalogEntry = {
  id: string;
  brand: string;
  typicalModels: string;
  connectModes: MachineConnectMode[];
  readableFields: string[];
  status: MachineSupportStatus;
  notes: string;
  /** 本轮是否实现直连读取 */
  directReadImplemented: boolean;
};

export const MACHINE_CATALOG: MachineCatalogEntry[] = [
  {
    id: "hb-roasters",
    brand: "HB Roasters（中国）",
    typicalModels: "Standard M2/M6/L2/L6；Model S M2S/M6S/L2S/L6S",
    connectModes: ["usb_serial"],
    readableFields: ["ET", "IT", "BT", "ambient/DT", "UNITS"],
    status: "direct_read_supported",
    notes:
      "Model S：CH34x · 115200 8N1 · TC4 READ；Standard：CP210x · 9600 8N1，协议待真机确认。只读，不发控制指令。",
    directReadImplemented: true,
  },
  {
    id: "kaleido",
    brand: "Kaleido",
    typicalModels: "各类家用/商用机",
    connectModes: ["usb_serial", "bluetooth_serial", "wifi_serial"],
    readableFields: ["BT", "ET（视机型）"],
    status: "registered_pending",
    notes: "已登记，直连待适配；可先导入 Artisan/Cropster 曲线文件。",
    directReadImplemented: false,
  },
  {
    id: "aillio-bullet",
    brand: "Aillio",
    typicalModels: "Bullet R1 / R2",
    connectModes: ["usb_vendor"],
    readableFields: ["BT", "ET", "鼓速等（厂商协议）"],
    status: "registered_pending",
    notes: "厂商专用 USB，待适配。",
    directReadImplemented: false,
  },
  {
    id: "probat",
    brand: "Probat",
    typicalModels: "商用系列",
    connectModes: ["ethernet", "phidget_usb"],
    readableFields: ["BT", "ET"],
    status: "registered_pending",
    notes: "Ethernet 或 Phidget USB，待适配。",
    directReadImplemented: false,
  },
  {
    id: "giesen-wxa",
    brand: "Giesen",
    typicalModels: "WxA 系列",
    connectModes: ["ethernet"],
    readableFields: ["BT", "ET", "功率等"],
    status: "registered_pending",
    notes: "Ethernet，待适配。",
    directReadImplemented: false,
  },
  {
    id: "loring-s",
    brand: "Loring",
    typicalModels: "S 系列",
    connectModes: ["ethernet"],
    readableFields: ["BT", "ET"],
    status: "registered_pending",
    notes: "Ethernet，待适配。",
    directReadImplemented: false,
  },
  {
    id: "diedrich-ir",
    brand: "Diedrich",
    typicalModels: "IR 系列",
    connectModes: ["usb_serial"],
    readableFields: ["BT", "ET"],
    status: "registered_pending",
    notes: "USB，待适配。",
    directReadImplemented: false,
  },
  {
    id: "toper",
    brand: "Toper",
    typicalModels: "商用系列",
    connectModes: ["modbus_tcp", "usb_serial"],
    readableFields: ["BT", "ET"],
    status: "registered_pending",
    notes: "Modbus TCP 或 USB，待适配。",
    directReadImplemented: false,
  },
  {
    id: "santoker",
    brand: "Santoker",
    typicalModels: "家用/商用",
    connectModes: ["wifi_serial", "bluetooth_serial"],
    readableFields: ["BT", "ET（视机型）"],
    status: "registered_pending",
    notes: "已登记连接类型，待适配。",
    directReadImplemented: false,
  },
  {
    id: "ikawa",
    brand: "Ikawa",
    typicalModels: "Pro / Home",
    connectModes: ["bluetooth_serial", "file_import_only"],
    readableFields: ["BT", "设定曲线"],
    status: "registered_pending",
    notes: "已登记；可优先文件导入。",
    directReadImplemented: false,
  },
  {
    id: "stronghold",
    brand: "Stronghold",
    typicalModels: "S 系列等",
    connectModes: ["usb_serial", "file_import_only"],
    readableFields: ["BT", "ET"],
    status: "registered_pending",
    notes: "已登记连接类型，待适配。",
    directReadImplemented: false,
  },
  {
    id: "generic-file",
    brand: "通用文件导入",
    typicalModels: "任何可导出 Artisan CSV 或 Cropster XLS 的机型",
    connectModes: ["file_import_only"],
    readableFields: ["BT", "ET", "事件（视文件）"],
    status: "curve_file_import",
    notes: "本轮支持 Artisan CSV 与 Cropster 风格 XLS 导入。",
    directReadImplemented: false,
  },
];

export function getMachineCatalog(): MachineCatalogEntry[] {
  return MACHINE_CATALOG;
}

export function getMachineById(id: string): MachineCatalogEntry | null {
  return MACHINE_CATALOG.find((m) => m.id === id) ?? null;
}
