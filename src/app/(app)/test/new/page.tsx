import type { Metadata } from "next";
import { TestFlow } from "@/components/jeweller/test-flow";

export const metadata: Metadata = { title: "Test a piece" };

export default function Page() {
  return <TestFlow />;
}
