import "./tablet.css";
import { TabletFrame } from "@/components/tablet/tablet-session";

export default function TabletLayout({ children }: { children: React.ReactNode }) {
  return <TabletFrame>{children}</TabletFrame>;
}
