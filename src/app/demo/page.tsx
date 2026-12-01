import type { Metadata } from "next";
import { DemoView } from "./demo-view";

export const metadata: Metadata = { title: "Demo" };

export default function Page() {
  return <DemoView />;
}
