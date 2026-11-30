/* eslint-disable @typescript-eslint/no-unused-vars -- stub keeps the real signature */
// [stub] stands in for @/lib/fingerprint/client (W2). Always fails, so records carry no fingerprint.
import type { Fingerprint, MatchResult } from "@/lib/types";

export const fingerprintClient = {
  async extract(_img: Blob | ImageData): Promise<Fingerprint> {
    throw new Error("[stub] fingerprint worker not available");
  },
  async match(_a: Fingerprint, _b: Fingerprint): Promise<MatchResult> {
    throw new Error("[stub] fingerprint worker not available");
  },
};
