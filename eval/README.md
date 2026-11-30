# Kasauti engine evaluation

`pnpm eval` runs the app's own `decide()` (`src/lib/verdict/fuse.ts`) over a CSV of weighings and writes:

- `eval/out/metrics.json`: every metric, its sample size, the model parameters, the data file's sha256 and one line per row.
- `eval/out/report.html`: one self-contained page (no network): headline metrics with 95% intervals, confusion matrix, abstention by truth, reliability diagram, excluded rows, model parameters, every row. A red banner appears whenever any row is simulated.

```sh
pnpm eval                                              # eval/data/pieces.csv; falls back to the simulated sample, with a warning, while it has no rows
pnpm eval -- --data eval/data/sample-simulated.csv     # any CSV with the schema below
pnpm tsx eval/gen-simulated.ts                         # regenerate the simulated sample (seeded; a test checks the committed file matches)
```

If `eval/out/fingerprint.json` exists (written by `scripts/eval-fingerprint.ts`), its numbers are copied into the report and `metrics.json`.

## CSV schema

One row per weighing (a piece weighed in two sessions is two rows with the same `piece_id`). Comma-separated, no quotes, no commas inside values. Blank lines and lines starting with `#` are ignored.

| column | values | meaning |
|---|---|---|
| `piece_id` | text, required | Stable id of the physical piece, e.g. `KJ-0042`. No customer names. |
| `session` | text | Capture session, e.g. `2026-12-03-shop`. |
| `piece_type` | `chain` `ring` `bangle` `coin` `earring` `pendant` `bar` `other` | As the operator would pick it in the app. |
| `declared_karat` | `24` `22` `20` `18` `14` | What the seller or hallmark claims. |
| `hollow_possible` | `0` / `1` | Operator says the piece may be hollow. |
| `has_stones` | `0` / `1` | Stones, enamel, lac, wax or any non-metal part. |
| `truth` | `genuine` `plated` `imitation` `hollow` `stone` | What the piece really is (see ground truth below). Tungsten- or steel-core fakes are `plated`. |
| `truth_source` | `hallmark` `huid` `xrf` `assay` `receipt` `simulated` | Where the truth came from. `simulated` rows trigger the red banner. |
| `w_air_g` | grams | Scale reading in air. |
| `w_water_g` | grams | **Apparent** weight while the piece hangs fully submerged (scale tared with the empty cradle already in the water). If your stand puts the water cup on the pan instead, the reading is the buoyancy: write `w_air_g − reading`. |
| `water_temp_c` | °C, or blank | Measured water temperature. Blank → the engine assumes 25 °C and widens the uncertainty (±2 °C). |
| `probe_surface` | index, or blank | Probe surface (high-frequency) index, copper coupon = 1.0, air = 0. Blank = no probe; then the next three columns are ignored. |
| `probe_depth` | index | Probe depth (low-frequency) index, same scale. |
| `probe_ferro` | `0` / `1` | Ferromagnetic response. |
| `probe_provenance` | `measured` / `simulated` | |
| `closeup_path` | path, or blank | Close-up photo for the fingerprint eval; not used here. |
| `temp_assumed` | `0` / `1`, optional | From `docs/DATA-CAPTURE.md`: `1` = `water_temp_c` holds a room temperature, not a water reading; the engine then treats it as assumed (±2 °C). |
| `consent`, `notes` | text, optional | From `docs/DATA-CAPTURE.md` (consent method and date, HUID, remarks). Ignored by the engine; never put names or phone numbers here. |

Columns beyond these are allowed and ignored. `truth_source` may be any non-empty text (the capture guide's `hallmark-HUID`, `xrf-slip`, `assay-certificate`, `jeweller-stock`, `purchase-receipt` all work); only `simulated` changes the report. The capture guide's cup method gives the displaced water; write `w_water_g = w_air_g − displaced` as it says. For the fingerprint eval (`scripts/eval-fingerprint.ts`), close-ups named `<pieceId>_<session>_close.jpg` (the guide's names) or `<pieceId>_<session>.jpg` are read; the guide's angle shots `_a1`…`_a4` are skipped.

Every row is weighed on a 0.01 g scale (`SCALE_RESOLUTION_G` in `metrics.ts`); weights are treated as typed. Rows with invalid values are excluded and listed with the reason; they are never silently dropped.

## Adding real weighings

1. Weigh each piece in air, then hanging in water on a thin wire cradle, with no bubbles on the piece (tap it; bubbles make the piece look lighter in water and the density low). Record the water temperature with a thermometer if you have one.
2. Record the ground truth from a hallmark/HUID, an XRF slip or an assay certificate for genuine pieces, and the purchase receipt for imitation or plated pieces. Never record a truth you inferred from Kasauti itself.
3. Append rows to `eval/data/pieces.csv` (keep the header). Do not edit `sample-simulated.csv`.
4. Freeze the test set before tuning anything: commit `pieces.csv`, note the commit, and do not change band edges or likelihood ratios afterwards on the strength of those same rows. Any later change gets a new `ENGINE_VERSION` and is evaluated on new pieces.
5. Run `pnpm eval` and read the sample sizes before the percentages.

## Metrics

| metric | definition |
|---|---|
| Fake recall | Rows with truth `plated` or `imitation` that the engine called `plated` or `not_gold`. Abstentions count as misses here. |
| Fakes passed as genuine | Fakes the engine called `consistent`: the dangerous error. |
| Genuine false alarm | Rows with truth `genuine` called `plated`, `not_gold` or `hollow` (strict: a solid piece called hollow counts). |
| Ambiguous handled safely | `hollow` truth called `hollow` or `abstain`, plus `stone` truth called `abstain`. |
| Abstention | Rows the engine sent to XRF (`abstain`), overall and per truth class. |
| Accuracy on answered rows | Non-abstain verdicts that match the truth (`genuine→consistent`, fakes→`plated`/`not_gold`, `hollow→hollow`). |
| Reliability / ECE | For every row, the engine's leading answer (most probable outcome other than abstain) and its probability, in ten bins. Bars on the diagonal mean the probabilities are calibrated. ECE = Σ (bin rows / rows) × |fraction correct − mean probability|. Rows where the model put no mass on any answer (stones) are left out. |

Every rate comes with k / n and a 95% Wilson interval. With 15 fakes, 15 of 15 caught still only bounds recall above 80%.

## The model (`kasauti-engine@1.0.0`)

A measurement-likelihood model, not trained ML. The same text heads `src/lib/verdict/fuse.ts`; the report prints the live values.

**Hypotheses.** Each is a band of true density (g/cm³), uniform inside the band. D is the declared karat's band: the mixture-model range (`1/ρ = Σ wᵢ/ρᵢ`, Au 19.32, Ag 10.49, Cu 8.96; copper-rich to silver-rich balance) widened by ±0.10 for solder, porosity and non-ideal mixing: 24K 19.22–19.42, 22K 17.52–18.15, 20K 16.10–17.04, 18K 14.89–16.06, 14K 12.94–14.40.

| hypothesis | band | prior | maps to |
|---|---|---|---|
| light | 0 – 6.5 | 1 | `hollow` if hollow-prone (very hollow or filled), else the fake label |
| base metal | 6.5 – 11.0 | 1 | fake label (brass 8.4–8.7, copper 8.96, sterling 10.36, zinc alloys 6.6–7.1) |
| between | 11.0 – D.low | 1 | `hollow` if hollow-prone, else `abstain` (hollow, filled or lower karat) |
| declared | D.low – D.high | 1 | `consistent` |
| above | D.high – 22.0 | 1 | `abstain` (higher karat than declared, or a dense core) |
| dense core | 11.0 – 19.6 | 0.05 | fake label (tungsten-alloy core under gold, rare in jewellery) |

Hollow-prone: `hollow_possible`, or piece type bangle, chain, earring or pendant. Fake label: `not_gold` when the probe surface reads non-gold, otherwise `plated` (including when there is no probe).

**Density likelihood.** The measured density is Normal(ρ, σ), σ propagated from the scale resolution (each reading uniform ±0.005 g) and, when assumed, the water temperature (uniform ±2 °C). For a band [a, b]: L = (Φ((b − ρ̂)/σ) − Φ((a − ρ̂)/σ)) / (b − a).

**Probe likelihood ratios** (multipliers; 1 when there is no probe or the sign is absent):

| observation | genuine hypotheses | solid genuine (declared, above) | fake hypotheses |
|---|---|---|---|
| surface index outside 0.10–0.80 (not gold-like) | × 0.0002 | (as genuine) | × 1 |
| ferromagnetic | × 0.0002 | (as genuine) | × 1 |
| \|depth − surface\| > 0.15 (layered) | × 1 | × 0.1 | × 1 |

The two 0.0002 ratios are placeholders until the probe kill-test data exist. They make one probe reading outweigh a gold-like density, as the spec requires; real probe error rates should replace them.

**Decision.** P(hypothesis) ∝ prior × L × probe ratios, summed per outcome. Then, in order: stones declared → `abstain` (density is meaningless); weight in air < 1.00 g → `abstain` (`too_light`); 2σ > the gap between the base-metal and declared bands (D.low − 11.0) → `abstain` (`uncertainty_wide`); otherwise the most probable outcome, unless it is an answer with probability < 0.90 → `abstain`, with the leading outcome and the runner-up in an `uncertainty_wide` reason. `confidence` is the model probability of the chosen outcome, so for an abstention it is the mass the model put on "cannot be explained by the declaration" and can be small.

## Simulated sample

`eval/data/sample-simulated.csv` holds 76 rows from `eval/gen-simulated.ts` (seed 20261201): genuine 22K and 18K chains, rings, coins, bangles, earrings and pendants; gold-plated brass and silver; brass, copper and zinc-alloy imitations; hollow 22K bangles (15–40 % void); stone-set pieces; gold-clad tungsten cores with a ferromagnetic probe. Densities: 22K 17.7–17.9, 18K 15.2–15.9, brass 8.4–8.7, sterling 10.3–10.4. Noise: scale repeatability σ 0.004 g then 0.01 g display rounding, trapped air bubbles on 15 % of rows, true water at 23–31 °C with half the rows left blank (assumed 25 °C), probe noise σ 0.02 on half the rows. The probe values are invented, not measured.

It shows how the engine behaves under its own physics. It is not evidence of accuracy on real pieces, and the report says so in red.

## Known limits

- A hollow piece whose effective density falls inside the base-metal band (below 11.0) reads `plated`. The probe's depth index is the intended way to catch these.
- At 0.01 g resolution, pieces under about 3 g rarely reach 0.90 for `consistent` and abstain. A 0.001 g balance fixes that.
- Without a probe, a density-matched core (tungsten alloy under gold) reads `consistent`.
- The probe window and likelihood ratios are placeholders until the kill test; a genuine piece whose surface index reads just outside 0.10–0.80 is called `not_gold`.
