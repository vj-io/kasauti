import type { Metadata } from "next";
import { Dashboard } from "@/components/lender/dashboard";

export const metadata: Metadata = { title: "Branch dashboard" };

export default function Page() {
  return <Dashboard />;
}
