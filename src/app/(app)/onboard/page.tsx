import type { Metadata } from "next";
import { Onboard } from "@/components/jeweller/onboard";

export const metadata: Metadata = { title: "Set up" };

export default function Page() {
  return <Onboard />;
}
