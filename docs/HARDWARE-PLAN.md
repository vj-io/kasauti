# Probe hardware plan (for the 27 Dec finale)

The prototype submission (13 Dec) stands on density, which needs only the jeweller's own scale. The eddy-current probe is the second physical signal that catches what density cannot: plating over a density-matched core (ASTM B777 tungsten heavy alloys overlap the whole 22K band, see `pnpm eval:reference`). Goal: a probe that passes the kill test before the finale.

## Buy list (India, prices as listed on 1 Dec 2026; check before ordering)

**Option A, fast and cheap (recommended):**

| Item | Qty | Where | Price |
|---|---|---|---|
| Seeed Grove 2-Channel Inductive Sensor (TI LDC1612, 101020599) | 2 | [Electronicscomp](https://www.electronicscomp.com/seeedstudio-grove-2-channel-inductive-sensor-ldc1612) (3 in stock) | ₹1,792 each incl. GST |
| ESP32 DevKit (30-pin, or Espressif ESP32-DevKitC-32E) | 2 | Robu / Amazon.in (~₹500), or [DigiKey India](https://www.digikey.in/en/products/detail/espressif-systems/ESP32-DEVKITC-32E/12091810) ₹951 | ~₹500–951 each |
| Grove-to-jumper cable, USB cable, small breadboard | 2 sets | any | ~₹300 |
| Calibration coupons: copper sheet, brass sheet (C260), a sterling-silver coin or strip | 1 each | local hardware / jeweller | ~₹300 |
| 22K reference piece | 1 | the shop's own hallmarked coin | — |

Total about **₹5,000** for two probes. The LDC1612 is the 2-channel sibling of the LDC1614 the firmware targets (same register map family); `firmware/kasauti-probe/` needs its channel count and I²C address checked against the LDC1612 datasheet. Its on-board coil is large (~cm scale): fine for coins, bangles and pendants, weaker on thin chains; a hand-wound 5–10 mm coil on channel 1 is the next step.

**Option B, the evaluation module:** TI LDC1614EVM, [DigiKey India](https://www.digikey.in/en/products/detail/texas-instruments/LDC1614EVM/5172355), ₹12,429, about 4 days to India, customs duty payable on delivery, one per 30 days. Matches the firmware exactly; costs more.

## Schedule

| When | What |
|---|---|
| 2 Dec | Order Option A (and Option B only if budget allows) |
| ~5–9 Dec | Parts arrive; flash firmware; read coupons (air, brass, copper) over BLE in the app's probe step |
| 13 Dec | Prototype submission goes in on density alone (no dependency on hardware) |
| 14–18 Dec | **Kill test** (firmware/README.md): 20 pieces blind (real 22K, real 18K, gold-plated brass, gold-plated silver); pass = clean separation of genuine vs plated on all 20 |
| 19–24 Dec | If it passes: replace the probe's placeholder likelihood ratios with measured ones, re-run eval, film a 20-second clip for the pitch. If it fails: keep the probe as roadmap and say so on stage |
| 27 Dec | Finale: live probe demo only if the kill test passed |

## Honesty rules

- Until the kill test passes, every probe value in the app stays labelled SIMULATED.
- Report the kill-test result whatever it is, with photos of the setup.
