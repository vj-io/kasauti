import type { Metadata } from "next";
import { Release } from "@/components/lender/release";

export const metadata: Metadata = { title: "Release check" };

export default function Page() {
  return <Release />;
}
