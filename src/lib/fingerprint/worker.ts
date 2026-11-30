// Module web worker for fingerprint extract/match. Started by client.ts; never import it directly.
//
// OpenCV: the npm build (public/opencv/opencv-5.0.0.js, a copy of
// node_modules/@techstark/opencv-js/dist/opencv.js, wasm inlined) is served as a static file and
// loaded once with a native dynamic import that the bundler leaves alone (webpackIgnore). It is
// a UMD script; run as a module it sets globalThis.cv to a Promise of the initialised module.
// Static file, not bundled: the 13 MB file never enters a Next build or chunk, and the service
// worker can cache it under /opencv/. The version is in the file name, so an upgrade is a new URL
// rather than a stale cache entry; update OPENCV_URL and the copy together.

import { extractFingerprint, matchFingerprints, ORB_PARAMS, setOpenCv, type CV } from "./orb";

const OPENCV_URL = "/opencv/opencv-5.0.0.js";

let ready: Promise<void> | undefined;

function loadOpenCv(): Promise<void> {
  ready ??= import(/* webpackIgnore: true */ OPENCV_URL)
    .then(async () => setOpenCv(await (globalThis as unknown as { cv: Promise<CV> }).cv))
    .catch((e) => {
      ready = undefined; // offline and not cached yet: let the next call retry
      throw e;
    });
  return ready;
}

/** Decode a photo straight to at most 640 px on the long side, so a 12 MP JPEG never enters the wasm heap. */
async function toPixels(image: Blob | ImageData): Promise<ImageData> {
  if (!(image instanceof Blob)) return image;
  const bmp = await createImageBitmap(image); // applies EXIF orientation
  const s = Math.min(1, ORB_PARAMS.longSide / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const ctx = new OffscreenCanvas(w, h).getContext("2d");
  if (!ctx) throw new Error("OffscreenCanvas 2D context unavailable");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return ctx.getImageData(0, 0, w, h);
}

addEventListener("message", async (e: MessageEvent) => {
  const { id, op } = e.data;
  try {
    await loadOpenCv();
    const result =
      op === "extract" ? extractFingerprint(await toPixels(e.data.image))
      : op === "match" ? matchFingerprints(e.data.a, e.data.b)
      : op === "ping" ? undefined
      : (() => { throw new Error(`unknown op ${op}`); })();
    postMessage({ id, ok: true, result });
  } catch (err) {
    postMessage({ id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
});
