import type { Metadata } from "next";
import { Records } from "@/components/jeweller/records";

export const metadata: Metadata = { title: "Records" };

export default function Page() {
  return <Records />;
}
