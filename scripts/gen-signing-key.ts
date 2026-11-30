// Prints a new server signing key for KASAUTI_SIGNING_KEY and its public key.
// Usage: pnpm tsx scripts/gen-signing-key.ts   (paste the first line into Render's dashboard; never commit it)
import { generateDeviceKey } from "../src/lib/records/sign";

const { privateKey, publicKey } = generateDeviceKey();
console.log(`KASAUTI_SIGNING_KEY=${privateKey}`);
console.log(`# public key (served by GET /api/records/[id] as serverPubKey): ${publicKey}`);
