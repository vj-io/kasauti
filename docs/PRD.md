# Kasauti — Product Requirements Document

Nov 20, 2026 · @Vaibhav Jangid · Tech4Bharat GAVS Hackathon 2026 · Problem 2.1 (Jeweltech, Applied AI)

## TL;DR

**Kasauti turns the 0.01 g scale every jeweller already owns, plus an optional low-cost eddy-current probe, into a fake-gold detector, and gives every piece of gold a verified record that a lender can trust.** Tagline: *Physics, not guesswork.*

- **Statement:** Problem 2.1, Jeweltech, Applied AI: customers cannot verify gold value, and small jewellers cannot prove it.
- **Decision:** BUILD. Hardware kill test on 30 Nov; submittable build by 12 Dec; finale on 27 Dec at Bangalore Palace.
- **Core (must ship):** mobile app that reads the shop scale, computes density, fingerprints each piece, fuses the evidence into a verdict, and issues a shareable record.
- **Wow (gated):** a clip-on eddy-current probe that detects plating and hidden base-metal cores beneath the surface. If it fails the kill test, the app ships alone and the product still stands.
- **Why it can win:** no public rival repo targets 2.1; the team has real-piece access through Kundanvi Jewels; results are measurable against physical ground truth; it targets a ₹19.4 lakh crore gold-loan market.
- **Never claims:** an exact karat from the probe or from photos. Exact purity always comes from XRF, a hallmark or an assaying centre.

## Problem statement

**Families cannot check the gold they sell or pledge, honest small jewellers cannot prove their valuations, and lenders keep accepting fake ornaments, because the instruments that settle the question cost lakhs.**

The official statement (2.1) names families exchanging old gold, often before weddings, and the one or two jewellers in small towns who serve them. Customers suspect short counts, honest jewellers lose ground to chains, and record lapses create compliance risk. Its boundary: purity claims must rest on instrument readings or hallmark records, and simulated readings must be labelled ([official statements](https://thegavshackathon.com/docs/Tech4Bharat-2026-Problem-Statements.pdf)).

| Evidence | What it shows | Source |
| --- | --- | --- |
| XRF gold testers in Indian listings cost about ₹6.8 lakh to ₹19 lakh | Small-town jewellers cannot afford the standard instrument | [TradeIndia](https://www.tradeindia.com/products/gold-purity-testing-machine-c9189494.html), [IndiaMART](https://m.indiamart.com/impcat/gold-testing-machine.html) |
| XRF reads only the surface; tungsten-filled forgeries defeat it | Even the expensive instrument misses hidden cores | [ETher NDE](https://ethernde.com/resources/knowledge-resource/conductivity/sigmacheck-2-eddy-current-conductivity-meter-gold-bullion-test) |
| Mandatory hallmarking covers 380 districts (Mar 2026) | Much of small-town India has no hallmark to check | [Indian Jeweller](https://www.indianjeweller.in/search-news/Facts) |
| Pieces bought before June 2021 may carry no HUID | Most household gold can only be verified by testing | [OneIndia](https://oneindia.com/india/how-to-verify-gold-coin-purity-in-india-this-dhanteras-when-buying-online-7892685.html) |
| Gold-loan book grew from ₹6.3 lakh crore (Mar 2023) to ₹19.4 lakh crore (Mar 2026) | The buyer side is very large and growing | [Outlook Business](https://www.outlookbusiness.com/markets/gold-loans-are-booming-in-india-why-indians-no-longer-see-pledging-gold-as-a-last-resort) |
| Fake ornaments worth about ₹23 crore found across nine ICICI branches in Nagpur | Appraisal fails at scale | [Goodreturns](https://www.goodreturns.in/news/icici-bank-gold-loan-scam-rs23crore-fraud-uncovered-fake-ornaments-found-across-nine-branches-nagpur-1499773.html) |
| A bank appraiser allegedly swapped about ₹10 crore of pledged ornaments for imitation jewellery | Vault swaps go undetected without a piece-level record | [Outlook Money](https://www.outlookmoney.com/amp/story/personal-finance/gold-loan-fraud-bank-appraiser-accused-of-siphoning-off-gold-ornaments-worth-rs-10-crore) |
| RBI now requires uniform assaying protocols across all branches, effective 1 Apr 2026 | Regulation pushes lenders toward standard, auditable testing | [Cyril Amarchand via Conventus Law](https://conventuslaw.com/report/india-fig-paper-no-52-rbi-directions-on-lending-against-gold-and-silver-collateral-a-harmonised-regulatory-framework/), [IMPRI](https://www.impriindia.com/?p=75015) |

**Cost of not solving it:** families keep selling and pledging blind, honest small jewellers keep losing trust to chains, and lenders keep absorbing fraud that a cheap, recorded test could have caught.

## Target users and personas

**The jeweller operates Kasauti, the family receives the record, and the lender pays for verification.** The personas below are illustrative and must be validated in field interviews.

| Persona | Context | Pain today | What Kasauti gives them | Pays? |
| --- | --- | --- | --- | --- |
| **Small jeweller** (primary operator) | One or two counters in a small town; owns a 0.01 g scale; no XRF; tests by touchstone and experience | Cannot prove a valuation to a suspicious customer; loses trust to chains; occasionally buys fakes | An instrument-backed verdict and a printed or shared record that shows every number and its source | Subscription or per-test fee (to validate) |
| **Family** (beneficiary) | Exchanging old gold before a wedding, or pledging it for a loan | Suspects short counts; has no copy of what was measured | A record they keep, can show any lender, and can re-verify later | Free |
| **Gold-loan appraiser** (operator at lender) | Branch or cooperative-society appraiser; touchstone plus experience | Fakes slip through; vault swaps are hard to prove; RBI wants uniform protocols | A standard test plus a piece fingerprint to check at pledge and at release | Lender pays |
| **Lender risk head** (buyer) | NBFC, small finance bank, cooperative bank | Fraud losses and audit findings | Auditable test records, duplicate-pledge flags, release-time swap checks | Per-verification or platform fee (to validate) |

Languages for the pilot: Hindi and Kannada first, English always.

## Goals

**Win problem 2.1 and contend for overall winner by showing a working, measured, physical demo that no other team can copy with simulated data.** The jury scores technical strength and entrepreneurial potential ([timeline](https://thegavshackathon.com/timeline)). Targets below are hypotheses to test, not claims.

**Hackathon goals**

1. **Shortlisted and win theme 2.1**, with a credible case for overall winner on 27 Dec.
2. **Measured on real pieces:** results on at least 100 real pieces plus at least 15 imitation or plated pieces, from two capture sessions, reported with a confusion matrix and a calibration plot.
3. **Reliable live demo:** the full flow runs on two phones in under 5 minutes, with every step working if third-party APIs fail.
4. **Field evidence:** at least one jeweller pilot and one gold-loan appraiser interview, documented with consent.

**Product goals (pilot)**

1. **Catch gross fakes:** at least 95% recall on plated or imitation pieces in the held-out test set.
2. **Do not insult honest gold:** at most 5% of genuine pieces wrongly flagged as fake.
3. **Know when unsure:** hollow, stone-studded or ambiguous pieces get "can't judge — send to XRF", never a confident wrong answer.
4. **Re-identify pieces:** at least 95% true-match rate at a 1% false-match rate on distinct pieces; stretch: at least 80% on identical-design pairs.
5. **Fast enough for a counter:** a full test in 90 seconds or less.

## Non-goals

**Kasauti screens for fakes and records evidence; it does not replace assaying, lending or hallmarking.**

| Out of scope (v1) | Why |
| --- | --- |
| An exact karat number from the probe or from photos | Eddy-current conductivity of gold and adulterated gold can be very similar ([US patent 6431748](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/6431748)); photos cannot measure purity, and the statement forbids non-instrument claims |
| Replacing XRF, fire assay or BIS assaying centres | Kasauti routes uncertain pieces to them; it is the cheap first screen |
| Valuing stone-studded pieces or estimating stone weight | Stones break the density method; flag and route instead |
| Disbursing loans or moving money | Lending is the lender's regulated job; Kasauti supplies evidence only |
| Silver, platinum or diamonds | Different physics and calibration; later |
| A consumer self-test kit without a scale | Needs its own calibration and support; later |
| Blockchain or tokens | A signed, append-only record solves the trust problem without them |

## User stories

**Small jeweller**

1. As a small jeweller, I want to test an old piece in under 90 seconds with my own scale so that I can give the customer an answer at the counter.
2. As a small jeweller, I want every number on the slip to show how it was measured so that a suspicious customer can see I am not cheating.
3. As a small jeweller, I want to be warned before I buy a plated fake so that I do not lose money on exchange.
4. As a small jeweller, when a piece is hollow or has stones, I want the app to say it cannot judge so that I do not give a wrong answer.
5. As a small jeweller, if my scale reading cannot be read from the photo, I want to type it and have it marked "typed" so that the record stays honest.

**Family**

1. As a family member, I want a copy of what was measured on my gold so that I can check it later or show it to a lender.
2. As a family member, I want to hear the result in Hindi or Kannada so that I understand it without reading.
3. As a family member, I want to choose who can see my record so that details of my gold do not leak.

**Gold-loan appraiser**

1. As an appraiser, I want a standard test with a recorded result so that my branch meets uniform assaying rules.
2. As an appraiser, I want to know if this exact piece was already recorded or pledged elsewhere so that I can stop double pledging.
3. As an appraiser, I want to re-check a piece at release so that a swapped ornament is caught before it leaves the vault.

**Lender risk head**

1. As a risk head, I want a dashboard of tests, flags and abstentions by branch so that I can see where fraud risk sits.
2. As a risk head, I want every verdict to carry its evidence so that audits can trace it.

## Requirements

**P0 is the app that works with the shop's own scale; the probe is P1 and gated by the 30 Nov kill test.** Each requirement lists its acceptance criteria.

### P0: must ship for the submission

**P0-1 Piece enrolment and fingerprint.** Capture 4 guided angles plus 1 close-up of a distinctive region (clasp, hallmark area or wear mark).

- [ ] Guided capture rejects blurred or badly lit frames and asks again
- [ ] Each piece gets an ID, image hashes and an embedding stored
- [ ] The same piece re-captured on another day matches its own record

**P0-2 Scale reading capture.** Read the shop scale's display from a photo; allow manual entry as a fallback.

- [ ] Display reader returns a value and a confidence score
- [ ] Low confidence asks for re-capture or manual entry
- [ ] Every value is tagged "read", "typed" or "read and typed agree"

**P0-3 Density by weighing in air and in water.** Deterministic calculation with water-temperature correction and an uncertainty range.

- [ ] Density and its ± range shown for every test
- [ ] Density mapped to a karat range, never a single karat number
- [ ] Hand-worked test cases match the app to 3 decimal places

**P0-4 Fusion verdict.** Combine density, declared karat, piece type and (when present) probe readings into one of five outcomes: consistent with declared karat, likely plated, likely hollow or filled, likely not gold, or can't judge — send to XRF.

- [ ] Each verdict shows its top reasons in plain language
- [ ] Verdict confidence is calibrated; below threshold the app abstains
- [ ] No verdict text claims an exact karat

**P0-5 Provenance on every number.** Each weight, density and reading shows how it was obtained and when.

- [ ] A record cannot be issued with an unlabelled value
- [ ] Any simulated reading is labelled "simulated" on screen and in the record

**P0-6 Kasauti record.** A signed, append-only record per test, shared as a link or QR code, with a customer copy.

- [ ] The customer can open the record without an account
- [ ] Any later edit creates a new version; the old one stays visible
- [ ] The record shows photos, readings, verdict, reasons and the jeweller's name

**P0-7 Verify and match.** One-to-one check at release (is this the same piece?) and one-to-many check at pledge (has this piece been recorded before?).

- [ ] Match result shows a score and a pass, fail or uncertain decision
- [ ] A swapped look-alike fails the one-to-one check in the demo set
- [ ] A piece recorded at "Lender A" is flagged at "Lender B"

**P0-8 Consent and privacy.** Consent captured before any photo; no address stored; customer controls sharing.

- [ ] Records are private by default and shared only by the customer's link
- [ ] Photos are stored encrypted; lenders see them only through a shared link

**P0-9 Works offline.** Capture and verdict work without internet; records sync when back online.

- [ ] A full test completes in airplane mode
- [ ] Sync never overwrites; conflicts are shown

**P0-10 Evaluation harness.** Scripts that reproduce every number in the pitch from the frozen dataset.

- [ ] One command regenerates the confusion matrix, calibration plot and match-rate curves
- [ ] The test set is split by piece, never by photo, so no piece appears in both train and test

### P1: build if the core is done (probe first)

- **P1-1 Eddy-current probe over Bluetooth** (gated by kill test): probe readings feed P0-4. Acceptance: separates gold from plated base metal on the 20-piece kill-test set.
- **P1-2 Voice in Hindi and Kannada:** verdict and record read aloud.
- **P1-3 Lender dashboard:** tests, flags and abstentions by branch and appraiser.
- **P1-4 HUID and XRF printout reading:** read the HUID from a close-up and the XRF slip from a photo; link to manual BIS Care verification.
- **P1-5 Valuation slip:** net weight × purity range × day's rate, with every deduction shown.

### P2: design for, do not build now

- Lender API and a consented registry shared across lenders
- Offers from several lenders on one verified record
- Insurer and inheritance-partition use cases
- Silver support; a consumer kit; phone-call (IVR) access for feature phones

## Product experience

**One counter flow does the test in about 90 seconds; two short lender flows reuse the same record.**

### Flow A: jeweller tests a piece (exchange or pre-pledge)

1. Customer gives consent on the jeweller's phone (tap or voice).
2. Guided capture: 4 angles plus 1 close-up; the app checks focus and light.
3. Weigh in air: photo of the scale display; the app reads it and shows "read" or asks to type.
4. Weigh in water on the hydrostatic stand: same capture.
5. Optional: touch the probe to the piece for 3 seconds.
6. Declare what the customer claims (for example 22K, solid, no stones).
7. Verdict screen: outcome, top reasons, density range, karat range, provenance badges.
8. Issue record: QR code and link to the customer, voice summary in their language.

### Flow B: lender checks at pledge

1. Appraiser scans the customer's record QR code or runs Flow A fresh.
2. The app re-captures the piece and runs a one-to-many match against the consented registry.
3. Result: new piece, matches this record, or already recorded elsewhere (flag).

### Flow C: lender checks at release

1. Appraiser re-captures the piece before handing it back.
2. One-to-one match against the pledge record, plus a quick re-weigh.
3. Pass releases the piece; fail blocks release and logs an incident.

### Screens

| Screen | What the user sees |
| --- | --- |
| Home | Today's tests, pending syncs, start test |
| Capture | Camera guide with angle prompts and quality checks |
| Scale reading | The photo, the value read, its confidence, and a type-it fallback |
| Probe | Live reading while the probe touches the piece (P1) |
| Verdict | Outcome badge, reasons, density and karat ranges, provenance badges, abstain message when unsure |
| Record | Shareable page with photos, readings, verdict, versions and QR code |
| Match | Score, pass or fail, and the two photos side by side |
| Lender dashboard | Tests, flags and abstentions by branch (P1) |

## System architecture

&#91;embedded content: Kasauti architecture · 3 inputs, 5 app modules, 2 cloud services\]

All measurement and the verdict run on the phone, so a test works offline; the cloud only keeps signed records and matches fingerprints across consented records. Suggested stack: a PWA or Flutter app with local storage and Bluetooth, a FastAPI backend, Postgres with a vector index for embeddings, and encrypted object storage for photos.

## AI and measurement design

**Physics is computed by deterministic code; machine learning reads displays, matches pieces and fuses evidence, and it abstains when unsure.** No language model ever writes a number into a record.

### What is deterministic and what is learned

| Component | Method | Why |
| --- | --- | --- |
| Density and its range | Deterministic formula below, with water-temperature correction and error propagation from the scale's 0.01 g resolution | Physics; must be exact and auditable |
| Density to karat range | Deterministic mixture rule with silver-rich and copper-rich bounds | Gives a range, never a single number |
| Scale display reading | Vision model as primary reader; seven-segment OCR (for example PaddleOCR or ssocr) as offline fallback; manual entry last | Hand transcription is error-prone |
| Piece fingerprint | Pretrained image embedding (for example DINOv2) for candidates, then local feature matching (for example SuperPoint with LightGlue, or SIFT with RANSAC) on the close-up, gated by weight within tolerance | Global embeddings alone confuse identical designs |
| Fusion verdict | Gradient-boosted trees (for example LightGBM) over density residual, declared karat, piece type, hollow flag and probe features; isotonic calibration; abstain below a confidence threshold | Small data, tabular features, needs calibrated confidence |
| Plain-language reasons | Template text filled from the top features; optional translation by a language model | Explanations must match the numbers exactly |

### The density calculation

```latex
\rho = \frac{W_{air}}{W_{air} - W_{water}} \cdot \rho_{water}(T)
```

```latex
\frac{1}{\rho_{alloy}} = \frac{w_{Au}}{19.32} + \frac{w_{Ag}}{10.49} + \frac{w_{Cu}}{8.96}
```

The first gives the piece's density (g/cm³). The second, solved at the silver-rich and copper-rich extremes, turns a measured density into a karat range. Hydrostatic weighing is imprecise for exact karat ([GIA study](https://gia.edu/gems-gemology/winter-1992-gold-content-mercer)), so Kasauti uses it to screen fakes and bound karat, not to certify it.

### Evaluation protocol

- **Dataset:** at least 100 genuine pieces (22K and 18K, chains, rings, bangles, coins) and at least 15 imitation or plated pieces, each captured in two sessions on different days under different light. Include at least 10 identical-design pairs.
- **Ground truth:** hallmark and HUID, XRF slip or assaying-centre certificate for genuine pieces; purchase receipt for imitations.
- **Split:** by piece, never by photo; the test set is frozen before any tuning.
- **Metrics:** confusion matrix; fake recall; genuine false-alarm rate; abstention rate; calibration error with a reliability plot; fingerprint true-match rate at 1% false-match rate and equal error rate; display-reader accuracy.
- **Baselines:** density alone; weight-only matching; image embedding alone; the jeweller's own touchstone or visual judgement on the same pieces.
- **Reporting rule:** every number in the pitch is regenerated by the evaluation harness (P0-10) and labelled measured, simulated or estimated.

## Hardware

**The core needs no new hardware: BIS requires registered jewellers to keep a 0.01 g weighing balance ([BIS guidelines](https://services.bis.gov.in/tmp/Circular_MdOo_2021-11-24.pdf)). The probe is a small, cheap accessory built from off-the-shelf parts.**

### Why an eddy-current probe can work

- Gold, copper and silver, the metals in 22K alloys, are diamagnetic and among the most conductive metals; fakes often use tungsten alloyed with nickel and iron, which are ferromagnetic ([US patent 8750570](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8750570)).
- Commercial verifiers already use this physics: the Sigma Metalytics PMV costs $1,299 and detects tungsten up to 1.5 mm beneath gold cladding ([Money Metals](https://www.moneymetals.com/precious-metals-verifier-pmv-original-sigma-metalytics/1749)), but it is built for coins and bars.
- A handheld eddy-current tester built for under $200 measured gilding and plating as well as commercial instruments ([AIC heritage paper](https://resources.culturalheritage.org/osg-postprints/?p=2514)).
- Risk: the response weakens when the target is smaller than the coil ([TI LDC sensor design guide](https://ti.com/document-viewer/lit/html/SNOA957B/GUID-4BD07190-803E-4924-B6C8-9CFE18A5F21F)), so the coil must be small and the lift-off fixed.

### Probe design (v1)

- ESP32 board with Bluetooth Low Energy, talking to the app
- TI inductance-to-digital converter (LDC1614 evaluation module or an LDC1101 breakout)
- Small coil (5–10 mm), smaller than typical chain links and ring bands, in a 3D-printed tip with a fixed spacer
- Two or more excitation frequencies (swapped tank capacitors): a higher one for the surface, a lower one for depth
- Calibration coupons: copper, brass, silver, and a known 22K coin, read at every start-up
- Optional free signal: the phone's magnetometer as a crude check for ferromagnetic cores

### Hydrostatic stand

A 3D-printed bridge that holds a water cup over the shop scale's pan, with a thin-wire cradle for the piece. It works with any 0.01 g pocket or counter scale.

### Parts to buy this week (prices to confirm)

- [ ] 2 × ESP32 development boards
- [ ] 1 × TI LDC1614 evaluation module (or 2 × LDC1101 breakouts)
- [ ] Enamelled copper wire for coils; capacitors for tank tuning
- [ ] 1 × 0.01 g pocket scale for the team (shops have their own)
- [ ] 10–15 imitation and gold-plated pieces from a local market
- [ ] Calibration coupons (copper, brass, silver)
- [ ] 3D printing for the probe tip and the water-cup bridge

## Data, privacy, trust and safety

**Photos of family gold are a theft risk, so Kasauti stores the least it can, keeps records private by default, and lets the customer decide who sees them.**

| Risk | Control |
| --- | --- |
| A leaked record tells a thief who owns what | No addresses stored; records private by default; shared only by the customer's link or QR code; links can be revoked |
| Photos misused or scraped | Photos encrypted at rest; lenders get access only through a customer-shared link; the registry matches on embeddings and hashes |
| A record quietly edited after the fact | Append-only versions; each record signed; the customer's copy carries the signature |
| A photo replayed instead of a live capture | In-app capture only, with timestamp and a random code shown on screen during capture |
| A tampered or uncalibrated scale or probe | Calibration-coupon and test-weight checks logged at start-up; out-of-range readings block a verdict |
| Overclaiming purity | No exact karat in any verdict; uncertain pieces routed to XRF or an assaying centre; simulated readings labelled, as the statement requires |
| Consent | Captured before any photo, in the customer's language; consent text to be reviewed against India's Digital Personal Data Protection Act |
| Field data for the hackathon | Consent forms for every piece photographed at Kundanvi or elsewhere; values blurred on request; no customer names in the dataset |

## Success metrics

**Success means measured accuracy on real pieces by 12 Dec, and evidence that a jeweller and a lender would use it by 24 Dec.** All targets are hypotheses; report what the data shows.

| Metric | Type | Success | Stretch | How measured |
| --- | --- | --- | --- | --- |
| Fake recall (plated or imitation) | Leading, model | ≥ 95% | 100% | Frozen test set, evaluation harness |
| Genuine false-alarm rate | Leading, model | ≤ 5% | ≤ 2% | Frozen test set |
| Abstention rate on ambiguous pieces | Leading, model | Abstains on all hollow or stone-studded test pieces | Same, with ≤ 15% abstention on solid pieces | Frozen test set |
| Fingerprint true-match rate at 1% false-match | Leading, model | ≥ 95% (distinct pieces) | ≥ 80% (identical-design pairs) | Two-session pairs |
| Display-reader accuracy | Leading, model | ≥ 98% exact readings | 100% | Held-out scale photos |
| Time per test at the counter | Leading, usability | ≤ 90 s | ≤ 60 s | Timed pilot sessions |
| Tests run in the jeweller pilot | Leading, adoption | ≥ 30 real tests in 5 days | ≥ 60 | App logs, with consent |
| Jeweller and lender intent | Lagging, business | One written letter of intent | A paid pilot or lender trial | Signed document |
| Agreement with the jeweller's own judgement | Lagging, trust | Disagreements explained by evidence | Jeweller changes a decision because of Kasauti | Pilot notes |

## Competitive landscape

**Each existing option does one piece of the job; none combines subsurface physics, density, a piece fingerprint and a portable record at a price a small jeweller can pay.** In a GitHub scan of 162 public Tech4Bharat and GAVS repos on 20 Nov 2026, none targeted problem 2.1; problem 2.2 had about 16.

| Alternative | What it does well | Gap Kasauti fills |
| --- | --- | --- |
| Benchtop XRF (₹6.8–19 lakh) | Accurate surface composition | Price; surface only, so thick plating and hidden cores can pass ([ETher NDE](https://ethernde.com/resources/knowledge-resource/conductivity/sigmacheck-2-eddy-current-conductivity-meter-gold-bullion-test)) |
| Eddy-current verifiers (Sigma Metalytics, Fischer Sigmascope) | Detect tungsten under cladding | Built for coins and bars; about $1,299 and up; no record or matching |
| Density apps ([Karat Gold](https://apps.apple.com/tn/app/karat-gold/id6480350721), [Omio GT](https://apps.apple.com/ua/app/omio-gt/id1642020627)) | Archimedes-based purity estimate | Single signal; Karat Gold says hollow and stone-studded pieces won't be checked |
| Photo "AI gold scanner" apps ([example](https://apps.apple.com/app/id6769170518)) | Easy, consumer-friendly | Estimate purity from colour and texture, which is guesswork and outside the statement's instrument rule |
| BIS Care app | Verifies a HUID against BIS records | Works only for hallmarked pieces with a readable HUID; no physical test |
| Lender software ([Pennant](https://www.pennanttech.com/blog/ai-in-gold-lending-how-agentic-ai-is-transforming-indias-oldest-form-of-credit/), [Digiqt](https://digiqt.com/blog/spurious-gold-detection-in-gold-loans/)) | Flag duplicate ornament images across loans | Lender-only; no instrument; no customer-held record |
| Augmont AI purity machine ([ThePrint](https://theprint.in/economy/augmont-rolls-out-ai-enabled-gold-purity-testing-machine-in-chennai/2947488/)) | Free kiosk test | Fixed location; one company's channel |

**Differentiation in one line:** physics from two independent signals, a fingerprint that follows the piece, and a record the customer holds, at a cost small jewellers can carry. **Copy risk:** the code is copyable in weeks; the labelled dataset of real pieces, calibration and jeweller and lender relationships are not.

## Business model and go-to-market

**Enter through jewellers, where the scale already exists, and make money from lenders, who carry the fraud losses.** All prices are hypotheses to test in interviews; none is validated.

| Phase | Customer | Offer | Revenue hypothesis |
| --- | --- | --- | --- |
| 1. Trust | Small jewellers | App free for a set number of tests a month; probe sold at or near cost; "Kasauti-verified" badge for the shop | Monthly subscription above the free tier |
| 2. Collateral | Cooperative societies, small finance banks, NBFC branches | Standard test at pledge, release-time swap check, branch dashboard | Fee per verification or per branch |
| 3. Network | Lenders and families | Consented registry across lenders flags double pledges; families collect offers from several lenders on one verified record | Registry fee; referral fee per loan |

**Market facts behind the plan:** India has 3.5 lakh+ jewellery retailers ([AOJ via Editorji](https://www.editorji.com/amp/business-news/indias-top-100-jewellery-retailers-1779690467503)); 2,36,624 BIS-registered jewellers and over 65 crore gold articles carrying a HUID ([DD India](https://ddindia.co.in/2026/11/bis-hallmarking-system-strengthens-consumer-trust-over-65-crore-gold-articles-get-huid/)); households hold an estimated 25,000 tonnes of gold ([Republic](https://www.republicworld.com/business/gold-rally-adds-117-lakh-crore-to-indian-household-wealth-in-2025)).

**Go-to-market steps:**

1. Pilot at Kundanvi Jewels, then at least two jewellers with no family connection.
2. Present at a local jewellers' association meeting with pilot results.
3. Run a trial with one cooperative society or rural bank branch on release-time checks.
4. Partner with a gold-loan software vendor or NBFC for the registry.

**Unit economics to measure:** price per test minus (vision-model calls + storage + support) per test; probe bill of materials versus selling price. **Jobs:** trained "Kasauti verifiers" at jewellers and lender branches.

## Build plan

**Four people, one gate a week: the probe kill test on 30 Nov, the identical-pair gate on 5 Dec, and a submittable build on 12 Dec, because the official submission deadline is still to be announced.**

&#91;embedded content: Kasauti build plan · 21 Nov to 27 Dec 2026\]

The probe and the field data run in parallel in the first full week, so the kill test has real pieces to test on.

| Role | Owns | Done by 12 Dec |
| --- | --- | --- |
| Hardware | Probe, Bluetooth link, hydrostatic stand, calibration coupons | Probe passing the kill test, or a documented fail |
| ML | Dataset, display reader, fingerprint, fusion model, evaluation harness | Frozen test set and reproducible metrics |
| App | Capture, offline storage, records, match screens, lender view | Flows A, B and C working end to end on two phones |
| Field and pitch | Consent, Kundanvi capture sessions, appraiser interview, pilot, demo script | At least 100 pieces captured, one interview, pitch draft |

**Cut first if late:** lender dashboard, voice, HUID and XRF reading, valuation slip, and the probe if it fails the kill test. Never cut: density, fingerprint, records, evaluation harness.

## Five-minute demo script

**The judges take part: they pick the piece, shuffle the chains and watch the record block a double pledge.** Every figure shown is labelled measured or simulated.

| Time | What happens on stage | What the judge sees | Fallback if it fails |
| --- | --- | --- | --- |
| 0:00–0:30 | The story: a mother exchanging gold before her daughter's wedding cannot check what the jeweller says; one line on lender fraud | One slide, then straight to the app | None needed |
| 0:30–1:30 | "₹1.2 lakh chain or ₹300 fake? You pick." Judge picks one; weigh in air and in water; probe touch | Scale read with "read" badge, density range, verdict in about 8 seconds | Manual entry badge if the reader fails; skip the probe step if it misbehaves |
| 1:30–2:15 | The plated fake: a piece whose surface is gold | Probe and density disagree with the surface; verdict "likely plated" | Show the density result alone |
| 2:15–3:00 | The judge shuffle: two identical-design chains photographed, shuffled behind the judge's back, one handed back | The app names which chain it is, with the match score | If identical pairs are not reliable, use two distinct pieces and say so |
| 3:00–3:45 | The record goes to "Lender B", which tries to accept the same chain | Flag: already recorded at Lender A; release check passes the true piece and fails the look-alike | Pre-loaded registry on the second phone; works offline |
| 3:45–4:30 | Measured results | Confusion matrix and match-rate curve from the frozen test set, sample sizes stated | Slide with the same charts |
| 4:30–5:00 | The close | "XRF costs ₹7–19 lakh. Kasauti costs a few thousand. There are 3.5 lakh jewellers and every gold-loan branch needs one." | None needed |

**Stage kit:** two phones, two probes, the hydrostatic stand, a pocket scale, the demo pieces, a power bank, and a recorded backup video of the full flow.

## Risks, kill test and mitigations

**The biggest risk is the probe on small, irregular jewellery; the kill test on 30 Nov decides it, and the app ships either way.**

**Kill test (30 Nov).** Build the probe and test 20 pieces: real 22K, real 18K, gold-plated brass and silver. Pass = the probe readings separate genuine gold from plated base metal on all 20 with a clear margin. Fail = drop the probe from the demo, keep it as roadmap, and ship the app (density, fingerprint, records).

**Second gate (5 Dec).** Fingerprint match on 10 identical-design pairs. If identical pairs cannot be told apart, the judge shuffle uses distinct pieces and the product focuses on release-time swap checks with weight plus close-ups.

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| Probe readings too noisy on chains and hollow bangles | High | Medium | Small coil, fixed spacer, multi-frequency; flag shapes it cannot read; app works without it |
| Identical machine-made pieces defeat the fingerprint | Medium | Medium | Close-ups of wear and hallmark area; weight gate; report the hard-case number honestly |
| Density misleads on hollow or stone-studded pieces | High | Medium | Detect and abstain: "can't judge — send to XRF" |
| Judges see it as another photo-AI gold app | Medium | High | Lead with physics and measured results; never estimate purity from photos |
| Tungsten-core fakes defeat density | Low for jewellery | High | The probe's magnetic and conductivity signal targets exactly this; say plainly what is not detected |
| Too few genuine pieces with known ground truth | Medium | High | Use hallmarked pieces and XRF or assaying slips; ask Kundanvi which pieces have certificates |
| Family-business bias in field evidence | Medium | Medium | At least two non-family jewellers and one lender interview |
| Submission deadline lands earlier than planned | Medium | High | Submittable build by 12 Dec; recorded demo video ready |
| Stage failure on 27 Dec | Medium | High | Two units, offline mode, backup video |

## Open questions

| Question | Owner | Blocking? |
| --- | --- | --- |
| Is the team registered, and does registration still close on 20 Nov? | Team lead | Yes, today |
| What is the solution-submission deadline and format (video, repo, deck)? The timeline still says to be announced | Team lead (watch HackCulture) | Yes |
| Is the team rule exactly 4 students or 1–4? Sources conflict | Team lead | Yes |
| What are the IP terms for work created during the hackathon? | Team lead | No |
| Which Kundanvi pieces have hallmark, XRF or assaying records for ground truth? Does the shop own an XRF? | Field and pitch | Yes |
| Does anyone on the team have ESP32 or sensor experience? | Team | Yes, decides probe owner |
| Can BIS Care HUID checks be automated, or only done by hand? | App | No |
| Will a cooperative society or bank branch talk to us about release checks? | Field and pitch | No |
| Does the consent text meet the Digital Personal Data Protection Act? | Legal advisor or mentor | No |
| What price per test would a jeweller and a lender actually pay? | Field and pitch | No |

## Sources

All pages accessed 20 Nov 2026.

- [Tech4Bharat 2026 problem statements (PDF)](https://thegavshackathon.com/docs/Tech4Bharat-2026-Problem-Statements.pdf)
- [Tech4Bharat timeline](https://thegavshackathon.com/timeline)
- [Gold loans booming — Outlook Business](https://www.outlookbusiness.com/markets/gold-loans-are-booming-in-india-why-indians-no-longer-see-pledging-gold-as-a-last-resort)
- [ICICI gold loan fraud, Nagpur — Goodreturns](https://www.goodreturns.in/news/icici-bank-gold-loan-scam-rs23crore-fraud-uncovered-fake-ornaments-found-across-nine-branches-nagpur-1499773.html)
- [Bank of Baroda appraiser case — Outlook Money](https://www.outlookmoney.com/amp/story/personal-finance/gold-loan-fraud-bank-appraiser-accused-of-siphoning-off-gold-ornaments-worth-rs-10-crore)
- [RBI gold collateral directions — Conventus Law](https://conventuslaw.com/report/india-fig-paper-no-52-rbi-directions-on-lending-against-gold-and-silver-collateral-a-harmonised-regulatory-framework/)
- [RBI gold loan directions — IMPRI](https://www.impriindia.com/?p=75015)
- [Hallmarking district coverage — Indian Jeweller](https://www.indianjeweller.in/search-news/Facts)
- [HUID and BIS Care — OneIndia](https://oneindia.com/india/how-to-verify-gold-coin-purity-in-india-this-dhanteras-when-buying-online-7892685.html)
- [BIS jeweller registration guidelines (PDF)](https://services.bis.gov.in/tmp/Circular_MdOo_2021-11-24.pdf)
- [BIS registered jewellers and HUID count — DD India](https://ddindia.co.in/2026/11/bis-hallmarking-system-strengthens-consumer-trust-over-65-crore-gold-articles-get-huid/)
- [India's top 100 jewellery retailers — Editorji](https://www.editorji.com/amp/business-news/indias-top-100-jewellery-retailers-1779690467503)
- [Household gold estimate — Republic](https://www.republicworld.com/business/gold-rally-adds-117-lakh-crore-to-indian-household-wealth-in-2025)
- [XRF tester listing — TradeIndia](https://www.tradeindia.com/products/gold-purity-testing-machine-c9189494.html)
- [Gold testing machines — IndiaMART](https://m.indiamart.com/impcat/gold-testing-machine.html)
- [Eddy current vs XRF for gold — ETher NDE](https://ethernde.com/resources/knowledge-resource/conductivity/sigmacheck-2-eddy-current-conductivity-meter-gold-bullion-test)
- [Sigma Metalytics PMV — Money Metals](https://www.moneymetals.com/precious-metals-verifier-pmv-original-sigma-metalytics/1749)
- [US patent 8750570 (automated authentication)](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8750570)
- [US patent 6431748 (nondestructive purity)](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/6431748)
- [Low-cost eddy current tester — AIC heritage paper](https://resources.culturalheritage.org/osg-postprints/?p=2514)
- [TI LDC sensor design guide](https://ti.com/document-viewer/lit/html/SNOA957B/GUID-4BD07190-803E-4924-B6C8-9CFE18A5F21F)
- [GIA: methods for determining gold content](https://gia.edu/gems-gemology/winter-1992-gold-content-mercer)
- [Karat Gold app](https://apps.apple.com/tn/app/karat-gold/id6480350721) · [Omio GT app](https://apps.apple.com/ua/app/omio-gt/id1642020627) · [Gold Identifier: AI Scanner app](https://apps.apple.com/app/id6769170518)
- [AI in gold lending — Pennant](https://www.pennanttech.com/blog/ai-in-gold-lending-how-agentic-ai-is-transforming-indias-oldest-form-of-credit/) · [Spurious gold detection — Digiqt](https://digiqt.com/blog/spurious-gold-detection-in-gold-loans/)
- [Augmont AI purity machine — ThePrint](https://theprint.in/economy/augmont-rolls-out-ai-enabled-gold-purity-testing-machine-in-chennai/2947488/)
