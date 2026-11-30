// Web Bluetooth client for the Kasauti probe (firmware/kasauti-probe). Browser only; Chrome on
// Android supports Web Bluetooth, iOS Safari does not.
//
// GATT contract (must match firmware/kasauti-probe/kasauti-probe.ino):
//   service  6f1a0001-4b61-7361-7574-692d70726f62
//   0002     notify + read, UTF-8 JSON, one object per notification:
//              reading {"s":surfaceIndex,"d":depthIndex,"f":0|1,"t":msSinceBoot,"c":msSinceBootAtCalibration}
//              status  {"cal":"air"|"place_brass"|"remove"|"place_cu"|"ok"|"fail","why"?:string}
//            readings stream (~5 Hz) only while the probe is calibrated. A notification cut short by
//            a 23-byte ATT MTU (older Android) is re-read in full with a long read.
//   0003     write, UTF-8 command "cal": recalibrate (air, brass coupon, copper coupon).
import type { ProbeReading } from "@/lib/types";
import type { ProbeSource } from "./index";

const uuid = (n: string) => `6f1a${n}-4b61-7361-7574-692d70726f62`;
export const PROBE_UUIDS = { service: uuid("0001"), reading: uuid("0002"), command: uuid("0003") } as const;

const BURST = 5;
const READ_TIMEOUT_MS = 5_000;
const CAL_TIMEOUT_MS = 120_000; // the operator places two coupons

type ReadingPacket = { kind: "reading"; s: number; d: number; f: boolean; t: number; c: number };
type Packet = ReadingPacket | { kind: "cal"; status: string; why?: string };

export function parsePacket(text: string): Packet | null {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text);
  } catch {
    return null;
  }
  if (!o || typeof o !== "object") return null;
  if (typeof o.cal === "string") return typeof o.why === "string" ? { kind: "cal", status: o.cal, why: o.why } : { kind: "cal", status: o.cal };
  const { s, d, f, t, c } = o;
  if ([s, d, t].every((v) => typeof v === "number" && Number.isFinite(v)) && (f === 0 || f === 1)) {
    return { kind: "reading", s: s as number, d: d as number, f: f === 1, t: t as number, c: typeof c === "number" ? c : (t as number) };
  }
  return null;
}

const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
};
const round3 = (x: number) => Math.round(x * 1000) / 1000;

/** Median of a burst; ferromagnetic by majority; calibration time from the device clock offset. */
export function summarise(burst: ReadingPacket[], nowMs: number, deviceId: string): ProbeReading {
  const last = burst[burst.length - 1];
  return {
    surfaceIndex: round3(median(burst.map((p) => p.s))),
    depthIndex: round3(median(burst.map((p) => p.d))),
    ferromagnetic: burst.filter((p) => p.f).length * 2 > burst.length,
    provenance: "measured",
    calibratedAt: new Date(nowMs - (last.t - last.c)).toISOString(),
    deviceId,
  };
}

// Minimal Web Bluetooth shapes (TypeScript's DOM lib does not ship them).
interface BtChar extends EventTarget {
  value?: DataView;
  readValue(): Promise<DataView>;
  startNotifications(): Promise<BtChar>;
  writeValue(v: BufferSource): Promise<void>;
}
interface BtDevice {
  id: string;
  gatt?: {
    connect(): Promise<{ getPrimaryService(u: string): Promise<{ getCharacteristic(u: string): Promise<BtChar> }> }>;
    disconnect(): void;
  };
}

export function isBleAvailable(): boolean {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

/** Asks the user to pick the probe (needs a user gesture), connects and subscribes. */
export async function connectBleProbe(opts: { onCal?: (status: string) => void } = {}): Promise<ProbeSource> {
  const bt = (navigator as unknown as { bluetooth?: { requestDevice(o: unknown): Promise<BtDevice> } }).bluetooth;
  if (!bt) throw new Error("Web Bluetooth is not available in this browser");
  const device = await bt.requestDevice({ filters: [{ services: [PROBE_UUIDS.service] }] });
  const service = await (await device.gatt!.connect()).getPrimaryService(PROBE_UUIDS.service);
  const notify = await service.getCharacteristic(PROBE_UUIDS.reading);
  const command = await service.getCharacteristic(PROBE_UUIDS.command);

  const listeners = new Set<(p: Packet) => void>();
  notify.addEventListener("characteristicvaluechanged", async () => {
    const dec = (v?: DataView) => new TextDecoder().decode(v);
    const p = parsePacket(dec(notify.value)) ?? parsePacket(dec(await notify.readValue().catch(() => undefined)));
    if (!p) return;
    if (p.kind === "cal") opts.onCal?.(p.status);
    for (const l of listeners) l(p);
  });
  await notify.startNotifications();

  /** Resolves when `step` returns true for a packet; rejects when it throws or on timeout. */
  const until = (step: (p: Packet) => boolean, ms: number, timeoutMsg: string) =>
    new Promise<void>((resolve, reject) => {
      const done = (err?: Error) => {
        clearTimeout(timer);
        listeners.delete(on);
        if (err) reject(err);
        else resolve();
      };
      const on = (p: Packet) => {
        try {
          if (step(p)) done();
        } catch (e) {
          done(e as Error);
        }
      };
      const timer = setTimeout(() => done(new Error(timeoutMsg)), ms);
      listeners.add(on);
    });

  return {
    kind: "ble",
    async read() {
      const burst: ReadingPacket[] = [];
      await until(
        (p) => p.kind === "reading" && burst.push(p) >= BURST,
        READ_TIMEOUT_MS,
        "The probe sent no readings. Calibrate it, then hold the piece on the tip.",
      );
      return summarise(burst, Date.now(), device.id);
    },
    async calibrate() {
      const done = until(
        (p) => {
          if (p.kind === "cal" && p.status === "fail") throw new Error(`Calibration failed: ${p.why ?? "unknown"}`);
          return p.kind === "cal" && p.status === "ok";
        },
        CAL_TIMEOUT_MS,
        "Calibration timed out. Place each coupon on the tip when asked.",
      );
      await command.writeValue(new TextEncoder().encode("cal"));
      await done;
    },
    disconnect() {
      device.gatt?.disconnect();
    },
  };
}
