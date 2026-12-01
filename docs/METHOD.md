# The Kasauti method

Kasauti is a screening test and a record, not an assay. It answers one question at the counter: *does this piece behave like the gold it is said to be?* When the measurements cannot settle that, it says so and sends the piece to XRF or an assaying centre.

## 1. Density from the jeweller's own scale

Every BIS-registered jeweller keeps a 0.01 g balance. Weigh the piece in air (W_air), then fully submerged in water (W_water, the apparent weight; with the cup method, W_water = W_air − displaced water). Then

ρ = W_air / (W_air − W_water) × ρ_water(T)

with ρ_water from the Tanaka (2001) formula at the water temperature. The uncertainty comes from the scale's resolution (each reading ± half a step, propagated through the formula) and, when the temperature is not measured, ±2 °C around 25 °C. Kasauti shows the density as a ±2σ range, never a bare number. Source: `src/lib/physics/density.ts`.

Gold is unusually dense. A gold–silver–copper alloy obeys 1/ρ = Σ wᵢ/ρᵢ (Au 19.32, Ag 10.49, Cu 8.96 g/cm³), so each karat spans a band between its copper-rich and silver-rich mixes: 22K about 17.5–18.2 g/cm³, 18K about 14.9–16.1. Common fakes sit far below: brass 8.4–8.7, copper 8.96, sterling silver about 10.4, zinc alloys 6.6–7.1. The same density can come from different mixes, so density gives a **karat range**, never a karat. Real yellow and nickel-white alloys also carry zinc (7.13 g/cm³), so the light bound allows up to 15 % zinc in the non-gold balance; this was set and checked against 26 published alloy datasheets (`pnpm eval:reference`). Palladium white golds can be denser than the silver-rich bound and then get "can't judge", never "fake". Source: `src/lib/physics/karat.ts`.

## 2. The verdict: a measurement-likelihood model

The verdict is decided by deterministic code (`src/lib/verdict/fuse.ts`, version `kasauti-engine@1.0.0`), not by a trained model or a language model. Each possible explanation of the piece is a band of true density (light, base metal, between, the declared karat's band, above it, and a rare density-matched core such as tungsten under gold). The measured density is treated as Normal(ρ, σ); the likelihood of each band is the probability mass the measurement puts on it per g/cm³. Probe readings, when present, multiply the odds by explicit ratios: a non-gold surface or a magnetic response makes "genuine" 5,000 times less likely; a surface/depth mismatch makes "solid" 10 times less likely. These ratios are placeholders until the probe is measured on real pieces.

Five outcomes: **consistent** with the declared karat, **likely plated**, **likely hollow** (or filled), **likely not gold**, **can't judge — send to XRF**. Kasauti abstains when stones are declared (density is meaningless), when the piece weighs under 1 g, when the measurement's ±2σ is wider than the gap between bands, or when the best answer's probability is below 0.90. With a 0.01 g scale, most pieces under about 3 g abstain: that is the honest limit of the instrument.

Every reason shown to the user is a template filled from the model's own numbers (`src/lib/i18n/reasons.ts`), in English, Hindi or Kannada.

## 3. The probe (optional, prototype)

A small coil driven by a TI LDC1614 measures how well the metal conducts at a high frequency (the surface) and a lower one (deeper), normalised to calibration coupons (air 0, copper 1.0; roughly %IACS/100). 22K alloys read about 0.22, brass about 0.28, silver above 0.9; a magnetic response means nickel or iron, as in tungsten-alloy cores, and karat gold is never magnetic. Very thin plating is invisible to the probe; density catches it. The firmware and wiring are in `firmware/`. Until the 20-piece kill test passes, the app uses a simulated probe and labels every simulated value "SIMULATED".

## 4. Fingerprint: is this the same piece?

A close-up of a distinctive spot (clasp, hallmark area, wear mark) is reduced to ORB keypoints and descriptors on the phone (OpenCV.js in a web worker). Two fingerprints are compared with ratio-tested matches and a RANSAC homography; the inlier count gives "same", "different" or "uncertain". Lenders use it with weight (within ±0.02 g or 0.2 %) to flag a piece already recorded elsewhere and to catch a swap at release. Known limit: identical machine-made designs can match each other, so the release check needs the weight and a close-up of wear, and the result is reported honestly.

## 5. Records

A record is canonical JSON (sorted keys), hashed with SHA-256, signed with the jeweller's device key (Ed25519) at the counter, and countersigned by the Kasauti server when it syncs. Versions are append-only and chained by hash; the database refuses edits. Photos are encrypted in the browser with AES-GCM; the key exists only in the customer's link (`#k=…`), which never reaches the server. No customer name, phone or address is stored. Anyone holding the link can re-verify every signature in their own browser.

## 6. Where AI is used (Lyzr Studio)

Language models read and explain; they never measure or decide. Six Lyzr agents are live (ids in `lyzr/agent-ids.json`, setup in `scripts/lyzr-setup.ts`):

- **scale-reader** (gpt-4o-mini, vision): reads the scale display from a photo; the operator always confirms or types, and the value carries its provenance.
- **huid-reader** (gpt-4o-mini, vision): reads the BIS hallmark's 6-character HUID from the close-up; a server-side shape check rejects partial reads, the operator confirms, and the app says a HUID is not proof of purity (verify it on BIS Care).
- **explainer** (Gemini 2.5 Flash, for fluent Hindi and Kannada): turns the verdict's own reasons into a plain explanation; any reply that introduces a number not in the verdict is discarded for the template text.
- **policy-qa** (Gemini 2.5 Flash, knowledge base of BIS hallmarking, the RBI 2025 gold-lending directions and this method note): answers questions with citations. The app calls it directly: in live tests the **copilot** manager agent sometimes routed questions to the wrong agent, so routing is deterministic code.
- **risk-analyst** (gpt-4o-mini): writes a lender's branch risk brief from aggregates only (no personal data), under the same number guard.
- A Lyzr Responsible-AI policy redacts names, phone numbers, emails and locations and blocks card numbers; its prompt-injection check is off because it flagged ordinary RBI questions as attacks. The agents have no tools and answer only from their inputs.

Every AI feature has a template or manual fallback, so a test works offline and without credits. Each server caps Lyzr calls per day.

## 7. What Kasauti never claims

An exact karat or purity. A replacement for hallmarking, XRF or fire assay. Detection of every fake: without the probe, a density-matched tungsten core passes the density test. Results on simulated data are always labelled simulated.
