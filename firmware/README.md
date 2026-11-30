# Kasauti probe (prototype)

A clip-on eddy-current probe that tells the app how well a piece's metal conducts, at the surface and a little deeper, and whether it is magnetic. It is P1 in the PRD: the app ships without it if it fails the kill test below.

**Status: never run on hardware.** `kasauti-probe/kasauti-probe.ino` compiles for an ESP32 DevKit (`arduino-cli compile --fqbn esp32:esp32:esp32`, arduino-cli 1.5.1, esp32 core 3.3.12, no warnings; 85 % of the default app partition). It has not been flashed or tested, and the LDC1614 register values come from the TI datasheet (SNOSCY9) as recalled while writing: check each one against the datasheet before the first power-on.

## How it works

- The **TI LDC1614** drives two LC tanks and reports their resonant frequency. Metal near a coil carries eddy currents that lower the coil's inductance, so the frequency rises; the better the conductor, the bigger the shift. A ferromagnetic metal (nickel, iron) raises the inductance instead, so the frequency falls.
- **Two channels, two depths.** CH0 (≈ 7 MHz) sees only the outer layer; CH1 (≈ 250 kHz) reaches deeper. Skin depth δ = 503 × √(ρ / f):

  | Metal (index ≈ %IACS/100) | δ at 7 MHz | δ at 250 kHz |
  |---|---|---|
  | 22K gold (≈ 0.22, estimate) | ≈ 0.05 mm | ≈ 0.28 mm |
  | Brass (≈ 0.28) | ≈ 0.05 mm | ≈ 0.25 mm |
  | Copper (1.0) | ≈ 0.02 mm | ≈ 0.13 mm |

  Electroplated gold (0.5–3 µm) is far thinner than either skin depth, so **the probe sees the brass under plating, not the plating**; density catches plated pieces. Thicker rolled or filled gold (10–50 µm) shows partly on CH0. A hollow piece has less metal under the low-frequency field, so CH1 reads lower than CH0.
- **Index** (what the app receives): conductivity relative to the copper calibration coupon, ≈ %IACS/100. The firmware maps each channel's frequency shift through the start-up coupons (air = 0, brass = `BRASS_INDEX`, copper = 1.0) by piecewise-linear interpolation, extended linearly above copper. The map is exact only at the coupons; small pieces, curved surfaces and a different lift-off all lower the reading.
- **Ferromagnetic** = CH1's frequency falls below its air value by more than `FERRO_REL`. Limitation: the LDC1614 measures frequency (inductance) only, so it flags a core only when the magnetic effect outweighs the eddy-current effect. A weakly magnetic tungsten-nickel-iron core under thick gold may just read as low conductivity. The LDC1101 (which also measures loss, Rp) or the phone's magnetometer would separate the two; not built.

## Bill of materials (per probe; prices are approximate and **to confirm**)

| Part | Qty | Approx. ₹ (to confirm) | Notes |
|---|---|---|---|
| ESP32 DevKit (ESP32-WROOM-32, USB) | 1 | 350–500 | Any classic ESP32 with BLE; not ESP32-S2 (no BLE) |
| TI LDC1614EVM, or an LDC1614 breakout module | 1 | 2,500–3,500 (EVM, import) / 1,200–2,000 (module) | The EVM has a 40 MHz oscillator; a bare module may not (see `F_REF`) |
| 40 MHz CMOS oscillator, 3.3 V | 0–1 | 50–100 | Only if the board has none on CLKIN |
| Enamelled copper wire, 0.15 mm (≈ 38 SWG) | 1 spool | 150–250 | For both coils |
| C0G/NP0 capacitors 330 pF and 33 nF, 1 % or 5 % | 2 each | 50–150 | C0G only: other dielectrics drift with temperature |
| 4.7 kΩ resistors | 2 | 10 | I²C pull-ups if the module has none |
| Copper sheet, 2 mm, 25 × 25 mm | 1 | 100–200 | Calibration coupon |
| Brass sheet, 2 mm, 25 × 25 mm | 1 | 100–200 | Calibration coupon; note its alloy (CuZn30 ≈ 0.28, CuZn37 ≈ 0.27) |
| Fine-silver coin (999), ≈ 10 g | 1 | market price | Check reading only (should read ≈ 1.0–1.1) |
| Known 22K coin, hallmarked with HUID | 1 | borrow from the shop | Check reading only |
| 3D-printed tip, 0.3 mm PET spacer, enclosure | 1 | 200–400 | Fixes the lift-off |
| Perfboard, headers, jumper wires | – | 100 | |

Per probe, without the silver and gold check pieces: roughly ₹3,500–6,000 (to confirm). The stage kit needs two.

## Wiring

```
 ESP32 DevKit                        LDC1614 (EVM sensor header or module)
 ┌──────────────┐                    ┌─────────────────────────────┐
 │ 3V3          ├────────────────────┤ VDD                         │
 │ GND          ├──────┬─────────────┤ GND                         │
 │              │      ├─────────────┤ ADDR   (low → I²C 0x2A)     │
 │              │      └─────────────┤ SD     (low → running)      │
 │ GPIO21 (SDA) ├──[4.7k to 3V3]─────┤ SDA                         │
 │ GPIO22 (SCL) ├──[4.7k to 3V3]─────┤ SCL                         │
 │ GPIO2  (LED) │ on-board LED       │ CLKIN ◄── 40 MHz oscillator │
 └──────────────┘                    │                             │
                                     │ IN0A ──┬── L0 surface ──┬── IN0B
                                     │        └── C0 330 pF ───┘   │
                                     │ IN1A ──┬── L1 depth ────┬── IN1B
                                     │        └── C1 33 nF ────┘   │
                                     └─────────────────────────────┘
```

Keep the coil leads short and twisted. Put each tank capacitor at the LDC pins, not at the coil.

## Coils (estimates: confirm with TI's LDC calculator before winding)

- **L0, surface:** 6 mm outer diameter, 15 turns of 0.15 mm wire, one layer, air core, ≈ 1.5 µH. With C0 = 330 pF: f ≈ 7 MHz (must stay below 8.75 MHz, or set FIN_DIVIDER to 2).
- **L1, depth:** 10 mm outer diameter, 40 turns of 0.15 mm wire in two layers, air core, ≈ 13 µH. With C1 = 33 nF: f ≈ 250 kHz.
- Mount L0 inside L1, coaxial, both faces flush with the tip, behind a 0.3 mm PET spacer glued in place: the spacer fixes the lift-off, which matters more than anything else for repeatability.
- The coils must be smaller than the part of the piece they sit on (TI's sensor design guide: the response falls fast when the target is smaller than the coil). 6 mm suits ring shanks and coins; most chain links are smaller and will read low.
- Check with an oscilloscope that each tank swings 1.2–1.8 V peak and tune `DRIVE_CURRENT` if not (datasheet, sensor drive current).

## Calibration (every power-on, and from the app's "Calibrate")

1. Power on with nothing metal within 5 cm of the tip. The LED blinks; the app shows `air` while the firmware averages the empty-tip frequencies.
2. `place_brass`: lay the brass coupon flat on the tip and hold still for about 2 s.
3. `remove`: lift it off.
4. `place_cu`: lay the copper coupon flat on the tip and hold still.
5. `ok`: readings start streaming (about 5 per second). `fail` carries a reason (`air reading unstable`, `timeout`, `copper does not read above brass`).
6. Check pieces, recorded in the kill-test sheet each session: silver coin (expect ≈ 1.0–1.1), 22K coin (expect ≈ 0.2), brass coupon (should read `BRASS_INDEX` ± 0.02).

Knobs at the top of the sketch: `BRASS_INDEX` (your brass coupon's conductivity relative to copper), `PRESENT_REL` and `STABLE_REL` (coupon detection), `FERRO_REL` (magnetic threshold), `DRIVE_CURRENT`, `F_REF`. Recalibrate when the room temperature changes by more than about 5 °C.

## BLE contract (same as `src/lib/probe/ble.ts`)

- Device name `Kasauti-Probe`, service `6f1a0001-4b61-7361-7574-692d70726f62`.
- `6f1a0002-…` notify + read, UTF-8 JSON, one object per notification:
  - reading: `{"s":0.221,"d":0.219,"f":0,"t":123456,"c":4567}`: surface index, depth index, ferromagnetic 0/1, ms since boot, ms since boot at calibration (the app turns `t − c` into `calibratedAt`).
  - status: `{"cal":"air" | "place_brass" | "remove" | "place_cu" | "ok" | "fail", "why"?: "…"}`.
- `6f1a0003-…` write: `cal` restarts calibration.
- MTU: the firmware accepts up to 185 bytes. A phone that keeps the 23-byte default (older Android) receives a cut notification; the app then re-reads the characteristic in full (long read).
- Web Bluetooth works in Chrome on Android and desktop, not in iOS Safari.

## Kill test (PRD gate: 20 pieces)

**Pieces (20):** 6 genuine 22K and 4 genuine 18K, each hallmarked with a HUID checked in the BIS CARE app (or with an XRF or assay slip); 6 gold-plated brass or imitation pieces (purchase receipt); 4 silver or gold-plated silver pieces. Mix rings, coins, bangles and chain sections.

**Procedure:**

1. Calibrate (above) and record the check-piece readings.
2. One person labels the pieces A–T and keeps the key; another runs the probe without knowing which is which.
3. For each piece take 3 readings at its flattest spot, lifting the probe off between readings. Record `s`, `d`, `f` and the spot used.
4. Recalibrate after every 10 pieces and record the check pieces again.
5. Enter every reading in `eval/data/pieces.csv` (`probe_surface`, `probe_depth`, `probe_ferro`, `probe_provenance = measured`).

**Pass:** using each piece's median reading, one threshold on the surface or the depth index puts all 10 genuine pieces on one side and all 10 others on the other, with a gap between the closest genuine and the closest non-genuine piece of at least 3 × the largest spread (standard deviation of the 3 readings) of any piece; and no genuine piece reads ferromagnetic. With 20 pieces this is a go/no-go gate, not an accuracy figure: never quote a percentage from it.

**Fail:** drop the probe from the demo, keep it on the roadmap, ship the app (PRD).

**What physics predicts:** silver-based fakes (≈ 0.7–1.05) separate easily. Gold-plated brass (≈ 0.28, the plating is invisible) and real 22K (≈ 0.22, estimate) sit close together, so that pair decides the test. If it fails on them only, try a thinner spacer and larger contact before giving up, and note that density alone already flags plated brass.
