import type { Metadata } from "next";
import { Pledge } from "@/components/lender/pledge";

export const metadata: Metadata = { title: "Pledge check" };

export default function Page() {
  return <Pledge />;
}
