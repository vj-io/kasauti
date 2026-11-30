// Lender dashboard aggregates (GET /api/dashboard). Types are safe to import from client code.
import type { CheckEvent, CheckKind, Outcome } from "@/lib/types";

export interface DashboardBranch {
  branch: string | null; // the operator's branch; null when the operator has none
  tests: number;
  outcomes: Record<Outcome, number>; // over test events
  abstentions: number; // test events with result "abstain"
  pledges: number;
  pledgeFlags: number; // pledge events with result "flag"
  releases: number;
  releaseFailures: number; // release events with result "fail"
}

export interface Dashboard {
  orgId: string;
  orgName: string;
  generatedAt: string;
  branches: DashboardBranch[]; // sorted, null branch first
  recent: (CheckEvent & { branch: string | null })[]; // last 20 events of the org, newest first
}

export function foldCounts(rows: { branch: string | null; kind: CheckKind; result: string; n: number }[]): DashboardBranch[] {
  const by = new Map<string | null, DashboardBranch>();
  for (const { branch, kind, result, n } of rows) {
    let b = by.get(branch);
    if (!b) {
      b = {
        branch, tests: 0, outcomes: { consistent: 0, plated: 0, hollow: 0, not_gold: 0, abstain: 0 },
        abstentions: 0, pledges: 0, pledgeFlags: 0, releases: 0, releaseFailures: 0,
      };
      by.set(branch, b);
    }
    if (kind === "test") {
      b.tests += n;
      if (result in b.outcomes) b.outcomes[result as Outcome] += n;
      if (result === "abstain") b.abstentions += n;
    } else if (kind === "pledge") {
      b.pledges += n;
      if (result === "flag") b.pledgeFlags += n;
    } else {
      b.releases += n;
      if (result === "fail") b.releaseFailures += n;
    }
  }
  return [...by.values()].sort((a, b) => (a.branch ?? "").localeCompare(b.branch ?? ""));
}
