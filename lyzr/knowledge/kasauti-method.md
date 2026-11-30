# The Kasauti method: what the app measures and what it never claims

Summary for the Kasauti policy-qa agent. Cite this file as "kasauti-method.md". The full method note is docs/METHOD.md in the Kasauti repository.

## In one line

Kasauti screens gold for fakes with physics: the jeweller's own 0.01 g scale gives the piece's density, an optional eddy-current probe reads how the metal conducts, and deterministic code turns the numbers into one of five verdicts. A language model never writes a number or picks a verdict.

## The five verdicts

- Consistent: the density fits the karat declared for the piece.
- Likely plated: gold outside, a cheaper metal inside.
- Likely hollow: lighter than solid gold of that karat (hollow, or filled with wax or lac).
- Likely not gold: the metal does not behave like gold.
- Can't judge: the measurements cannot settle it; send the piece to XRF or an assaying centre. Kasauti abstains whenever the chosen verdict's probability is below 0.90, when the piece weighs under 1 g, when stones are declared, or when the measurement is too uncertain.

## Density (hydrostatic weighing)

- Weigh the piece in air, then hanging in water. Density = weight in air ÷ (weight in air − weight in water) × density of water at the water's temperature.
- Gold is far denser than the metals used in fakes: 22K gold is about 17.5–18.2 g/cm³, 18K about 14.9–16.1, while brass is about 8.4–8.7, copper 8.96 and sterling silver about 10.4.
- The scale's 0.01 g resolution and the water temperature set an uncertainty range, which Kasauti shows with every result.
- Density gives a karat RANGE, never an exact karat: different mixes of gold, silver and copper give the same density. Hydrostatic weighing is a screening test, not an assay.
- Density misleads on hollow pieces and pieces with stones, enamel, lac or wax. Kasauti asks about these and abstains or says "likely hollow".

## The probe (optional, prototype)

- A small coil reads how well the metal conducts, at a high frequency (the surface) and a low frequency (deeper inside). Readings are on a scale where the copper calibration coupon is 1.0 and air is 0. Karat gold alloys are expected to read about 0.15–0.25, brass about 0.28 and silver above 0.9; these are estimates until the kill test measures real pieces.
- A magnetic response means nickel or iron, as in tungsten-alloy cores hidden under gold. Karat gold is never magnetic.
- Very thin gold plating cannot be seen by the probe; density catches it.
- Every simulated probe reading is labelled "simulated" on screen and in the record. The probe is a prototype until it passes the team's 20-piece kill test.

## Records

- Every test can become a signed record: readings, verdict, reasons, photos and the jeweller's name, signed on the jeweller's phone and countersigned by the server. Any change creates a new version; old versions stay visible.
- No customer name, phone number or address is stored. Photos are encrypted; the key travels only in the link the customer shares.
- A lender can check a record's signatures, compare a close-up photo of the piece with the recorded one, and see if the same piece was recorded at another lender (only for customers who opted in).

## What Kasauti never claims

- It never states an exact karat or purity. Exact purity comes only from the BIS hallmark (HUID), an XRF test or an assaying centre.
- It is not an assay and not a valuation certificate. Its valuation slip, if used, shows a range from the karat range and the day's rate typed by the jeweller.
- It does not replace the assaying RBI requires lenders to do; it adds a recorded, repeatable screening step.
