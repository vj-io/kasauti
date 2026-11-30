// Node-only OpenCV loader (vitest, scripts/eval-fingerprint.ts). The browser worker loads the
// same build from /opencv/ instead; never import this file from client code (13 MB).
// require, not import: the package's module.exports is a Promise, and ESM interop wrappers
// copy its `then` onto a namespace object that then cannot be awaited.
import { createRequire } from "node:module";
import type { CV } from "./orb";

export async function loadOpenCvNode(): Promise<CV> {
  return createRequire(import.meta.url)("@techstark/opencv-js") as Promise<CV>;
}
