// Judge demo profiles on one phone: a jeweller, two lenders' appraisers and a risk head, each a
// real registered operator with its own device key, kept beside the phone's own profile. Exactly
// one profile is active (the operator every screen and the sync use); switching swaps it.
import { useEffect, useState } from "react";
import { DEMO_PROFILES, type DemoProfile, type DemoSlot } from "@/app/demo/samples";
import { generateDeviceKey, type DeviceKey } from "@/lib/records/sign";
import { dropProfile, getDeviceKey, getOperator, getProfile, putProfile, setActiveProfile, syncNow, type LocalOperator } from "./db";

const OWN = "own"; // the phone's own (non-demo) profile, set aside while a demo profile is active
const slotKey = (slot: DemoSlot) => `demo:${slot}`;

async function register(p: DemoProfile): Promise<{ op: LocalOperator; key: DeviceKey }> {
  const key = generateDeviceKey();
  const res = await fetch("/api/operators", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: p.name, role: p.role, orgName: p.orgName, orgKind: p.role === "jeweller" ? "jeweller" : "lender", branch: p.branch, devicePubKey: key.publicKey, joinCode: p.joinCode }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  const op: LocalOperator = {
    localId: crypto.randomUUID(),
    name: p.name,
    role: p.role,
    orgName: p.orgName,
    branch: p.branch,
    devicePubKey: key.publicKey,
    status: "registered",
    token: body.token,
    operator: body.operator,
    createdAt: new Date().toISOString(),
    demo: p.slot,
  };
  return { op, key };
}

/** The demo profiles already on this phone. */
export async function demoProfiles(): Promise<Partial<Record<DemoSlot, LocalOperator>>> {
  const out: Partial<Record<DemoSlot, LocalOperator>> = {};
  for (const p of DEMO_PROFILES) {
    const { op, key } = await getProfile(slotKey(p.slot));
    if (op?.status === "registered" && key) out[p.slot] = op;
  }
  return out;
}

/** Registers whichever demo profiles this phone does not have yet (needs the network; one call each). */
export async function startDemo(): Promise<void> {
  const have = await demoProfiles();
  for (const p of DEMO_PROFILES) {
    if (have[p.slot]) continue;
    const { op, key } = await register(p);
    await putProfile(slotKey(p.slot), op, key);
  }
}

/** Makes a demo profile the active one. The phone's own profile is kept aside, and anything the
 *  current profile still has queued is sent first, while its own token is still the one in use. */
export async function switchProfile(slot: DemoSlot): Promise<LocalOperator> {
  const target = await getProfile(slotKey(slot));
  if (!target.op || !target.key) throw new Error("demo profile missing");
  const cur = await getOperator();
  if (cur && !cur.demo && !(await getProfile(OWN)).op) await putProfile(OWN, cur, await getDeviceKey());
  if (cur && navigator.onLine) await syncNow().catch(() => {});
  await setActiveProfile(target.op, target.key);
  return target.op;
}

/** Back to the phone's own profile, or to a phone never set up. Demo profiles stay for next time. */
export async function leaveDemo(): Promise<void> {
  if (navigator.onLine) await syncNow().catch(() => {});
  const own = await getProfile(OWN);
  await setActiveProfile(own.op, own.key);
  if (own.op) await dropProfile(OWN);
}

let lastSlot: DemoSlot | null | undefined;

/** The active demo profile's slot; null when the active profile is not a demo one; undefined while loading. */
export function useDemoSlot(): DemoSlot | null | undefined {
  const [slot, setSlot] = useState(lastSlot);
  useEffect(() => {
    getOperator().then(
      (op) => setSlot((lastSlot = (op?.demo as DemoSlot | undefined) ?? null)),
      () => setSlot(null),
    );
  }, []);
  return slot;
}
