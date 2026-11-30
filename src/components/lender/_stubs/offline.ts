// STUB for W5a (@/lib/offline): the operator session stored on this device after /onboard.
// Assumed shape: getOperator() → { operator, token } | null. Reads localStorage "kasauti.operator". Delete at integration.
import type { Operator } from "@/lib/types";

export async function getOperator(): Promise<{ operator: Operator; token: string } | null> {
  try {
    const raw = localStorage.getItem("kasauti.operator");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
