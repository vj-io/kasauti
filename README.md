# Kasauti — *Physics, not guesswork.*

**Fake-gold screening on the jeweller's own 0.01 g scale, and a signed gold record that a family keeps and a lender can trust.**

Tech4Bharat GAVS Hackathon 2026 · Theme: Jeweltech · Problem 2.1 · Applied AI · Team Chutki (Vaibhav Jangid, Jashan Sahasrabudhe)

---

## The problem

Families exchanging or pledging old gold cannot check what they are told. Honest small-town jewellers cannot prove their valuations. Lenders keep accepting fakes and suffer vault swaps. The instrument that settles it, an XRF tester, costs ₹6.8–19 lakh and reads only the surface. Most household gold has no HUID.

## What Kasauti does

| For | Kasauti gives |
|---|---|
| **Jeweller** | A counter test designed to take about 90 seconds: guided photos, the scale read from a photo, density from weighing in air and water, an optional eddy-current probe, and one of five honest verdicts with reasons. |
| **Family** | A signed record (QR / WhatsApp link) with photos, readings and verdict, in Hindi, Kannada or English, read aloud, private by default. |
| **Lender** | Check a record's signatures, flag a piece already pledged or recorded at another lender, block a swapped piece at release, and a branch risk dashboard. |

Five verdicts: **Consistent** · **Likely plated** · **Likely hollow** · **Likely not gold** · **Can't judge — send to XRF**. Kasauti never claims an exact karat.

## How it works

- **Physics in deterministic code**: hydrostatic density with propagated uncertainty, alloy mixture bounds, and a measurement-likelihood verdict that abstains below 90 % confidence. See [docs/METHOD.md](docs/METHOD.md).
- **Provenance on every number**: read, typed, measured, computed, assumed or simulated.
- **Fingerprint**: ORB features of a close-up, matched on the phone (OpenCV.js in a web worker).
- **Signed, append-only records**: Ed25519 on the device, countersigned by the server, hash-chained versions; photos AES-GCM encrypted in the browser with the key only in the share link.
- **Offline first**: installable PWA; the whole test runs without network and syncs later without overwriting.
- **Lyzr Studio agents** read the scale display and the BIS hallmark (HUID) from photos, explain verdicts in Hindi/Kannada/English, answer BIS/RBI rule questions with citations from a knowledge base, and write lender risk briefs. A number guard discards any AI text that introduces a number. See [lyzr/README.md](lyzr/README.md).
- **Probe hardware**: ESP32 + TI LDC1614 eddy-current probe over Web Bluetooth. See [firmware/README.md](firmware/README.md).

Architecture and module contracts: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Live demo

**https://kasauti-q2m5.onrender.com** (free tier: the first visit after a quiet spell can take about a minute to wake up).

**Judges: open [/demo](https://kasauti-q2m5.onrender.com/demo).** One tap sets up a jeweller, two lenders and a risk head on one device, with sample photos and scale readings, so the whole story (test a fake, issue the record, pledge at Lender B, a failed release, the dashboard) works without a camera, a scale or real gold. Demo organisations use public join codes `KUNDANVI-DEMO`, `LENDER-A-DEMO`, `LENDER-B-DEMO`; every record made from a sample is signed with a DEMO SAMPLE note. Sample record: [plated chain](https://kasauti-q2m5.onrender.com/r/demo-chain-plated-brass#k=hJBctgh6F7ulFmukR99LYeY21wdZKaDceK-Q-2PHLGY).

## Run it

Requirements: Node 22+, pnpm 10.

```bash
pnpm install          # also copies OpenCV.js into public/opencv/
pnpm dev              # http://localhost:3000, embedded Postgres (PGlite) in .data/
pnpm test             # unit and integration tests
pnpm eval             # evaluation report → eval/out/report.html
```

Environment variables are listed in [.env.example](.env.example). A local production run (`pnpm build && pnpm start`) needs `KASAUTI_SIGNING_KEY` (64 hex characters, or any random secret of 32+ characters); `pnpm dev` generates a development key. Without `LYZR_API_KEY`, every AI feature falls back to templates; `LYZR_MOCK=1` gives canned answers for demos and tests.

Deploy: [render.yaml](render.yaml) (one web service + Postgres).

## Evaluation

`pnpm eval` runs the app's own verdict engine on `eval/data/pieces.csv` (real weighings, captured with [docs/DATA-CAPTURE.md](docs/DATA-CAPTURE.md)) and reports the confusion matrix, fake recall, genuine false-alarm rate, abstention rate and a reliability diagram. Until real data is in, it uses `eval/data/sample-simulated.csv` and the report says **SIMULATED** in red.

`pnpm eval:reference` checks the engine against **published** densities: 26 gold-alloy datasheets (Cooksongold, United PMR, Rio Grande, LBMA), 11 base metals and 7 tungsten heavy-alloy grades (ASTM B777), every row linked to its source in `eval/data/reference-alloys.csv`. Result with engine 1.1.0: 26/26 genuine alloys read consistent with their karat, 11/11 base-metal fakes caught, 7/7 under-karat or dense fakes never read consistent, 3/3 palladium white golds never called fake, and 4/7 tungsten-alloy grades already rejected by density alone (the rest need the probe). These are computed weighings of published densities, not field measurements. The check found that real yellow and nickel-white golds carry zinc, which the first model ignored (16/26 before the fix).

## Honest limits

- Density cannot see a density-matched tungsten core; that is what the probe is for.
- Pieces under about 3 g often get "can't judge" with a 0.01 g scale.
- Identical machine-made designs can fool the photo fingerprint; release checks also use weight.
- The probe is a prototype until it passes the team's 20-piece kill test; simulated readings are labelled.
- Hindi and Kannada text is machine-drafted and under native review.

## Licence

MIT for the code. Knowledge-base summaries cite their sources.
