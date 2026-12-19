import { BridgeDeviceList } from "@/components/machine/bridge-device-list";
import { Toolbar } from "@/components/ui/toolbar";

export default function TabletMachinesPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar title="烘焙设备" description="显示当前工作室设备的最近心跳和采样。" />
      <BridgeDeviceList />
    </div>
  );
}
