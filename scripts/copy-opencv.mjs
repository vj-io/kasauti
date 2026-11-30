// Copies the OpenCV.js build into public/ so the fingerprint worker can load it as a static,
// versioned file (src/lib/fingerprint/worker.ts: OPENCV_URL). Runs on every pnpm install.
import { copyFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const pkgDir = dirname(require.resolve("@techstark/opencv-js/package.json"));
const { version } = require("@techstark/opencv-js/package.json");
const src = join(pkgDir, "dist", "opencv.js");
const outDir = join(process.cwd(), "public", "opencv");
const dest = join(outDir, "opencv-5.0.0.js");
if (!version.startsWith("5.0.0")) throw new Error(`opencv-js ${version}: update OPENCV_URL in worker.ts and this script`);
mkdirSync(outDir, { recursive: true });
if (!existsSync(dest) || statSync(dest).size !== statSync(src).size) copyFileSync(src, dest);
console.log(`[copy-opencv] ${dest} (${statSync(dest).size} bytes)`);
