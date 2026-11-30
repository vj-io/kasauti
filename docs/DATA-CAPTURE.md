# Capturing real pieces for the Kasauti evaluation

This protocol turns an afternoon at a jewellery shop into the measured results in the pitch. Every number in the deck and video comes from `pnpm eval` run on the file you fill here, so follow it exactly and write down anything that goes differently.

**Target by 8 Dec:** at least 40 genuine pieces and 10 fake or plated pieces, each weighed in two sessions on different days. The PRD goal is 100 genuine and 15 fake; 40 and 10 is the minimum that gives a meaningful confusion matrix. Include at least 5 pairs of identical-design pieces (same chain or ring design from the same batch).

## What you need

- The shop's 0.01 g scale. Note its make and model once.
- A small clear plastic or glass cup, about 150 ml, with clean tap water at room temperature.
- A thin nylon fishing line or cotton thread, about 20 cm. Thinner is better.
- A thermometer if you have one. Otherwise write "assumed" and the room temperature.
- A phone with good light and a plain dark cloth to photograph on.
- Consent forms (below). No customer names are recorded anywhere.

## Never test these

- Pieces with stones, enamel, lac, wax or glue inside. Water can damage them and their density means nothing. Record them in the sheet as `has_stones = 1` without weighing in water, so the app's "can't judge" path is tested.
- Antique or fragile pieces the owner is worried about.

## Steps for each piece (about 3 minutes)

1. **Label.** Give the piece an id: `K001`, `K002` and so on. Write it on a paper slip that stays with the piece.
2. **Photos.** On the dark cloth, take 4 photos from different angles (top, side, back, angled) and 1 close-up of a distinctive spot: clasp, hallmark area, a scratch or wear mark. Name them `K001_s1_a1.jpg` … `K001_s1_a4.jpg` and `K001_s1_close.jpg` (s1 = session 1). The close-up is what identifies the piece later; fill most of the frame and keep it sharp.
3. **Weigh in air.** Zero the scale, place the dry piece, wait until the reading is steady, and photograph the display. Write the number as `w_air_g`.
4. **Weigh in water (cup method, no stand needed).**
   1. Put the cup of water on the scale and press zero (tare).
   2. Tie the thread to the piece. Holding the thread, lower the piece fully into the water so that it is completely under water but touches neither the bottom nor the sides of the cup. Keep your hand still. No bubbles should cling to it; tap gently if they do.
   3. Wait for a steady reading and photograph the display. This number is the **displaced water** in grams.
   4. Write `w_water_g = w_air_g − displaced`. Example: 10.48 g in air, 0.59 g displaced → `w_water_g = 9.89`.
5. **Water temperature.** Write the thermometer reading, or the room temperature with `temp_assumed = 1`.
6. **Declaration.** What the owner or tag claims: karat (22, 18, 14), piece type (chain, ring, bangle, coin, earring, pendant), hollow possible (bangles, some chains: 1), stones (0 or 1).
7. **Ground truth.** How you know what it really is, in `truth` and `truth_source`:
   - `genuine` with `hallmark-HUID` (write the HUID in notes), `xrf-slip`, `assay-certificate` or `jeweller-stock` (the shop's own tested stock).
   - `plated` or `imitation` with `purchase-receipt` (bought as fake) or `xrf-slip`.
   - `hollow` when you know it is hollow.
   Never guess the truth. If you do not know, leave the piece out.
8. **Session 2.** On another day, in different light, repeat steps 2 to 5 for the same pieces with `s2` names. This tests whether a piece is recognised again and whether weighing repeats.

## The sheet

Fill `eval/data/pieces.csv` (one row per piece per session). The header is already in the file; `eval/README.md` explains each column. A Google Sheet with the same columns, exported as CSV, is fine.

## Fakes to buy (about ₹1,500 to ₹3,000 total)

From a local imitation-jewellery market: 3 gold-plated brass chains, 2 gold-plated silver pieces, 3 one-gram-gold rings or earrings, 2 imitation bangles. Keep the receipt photo: that is their ground truth.

## Consent (read aloud, in the owner's language, before any photo)

> We are students testing a gold-checking app for a competition. We will photograph and weigh this piece. We do not record your name, phone or address. The photos are used only to test the app and may appear, blurred if you wish, in our presentation. You can say no or ask us to delete them at any time.

Record `consent = tap/verbal` and the date in the notes column. Blur on request.

## After each session

- Copy the photos into `eval/data/photos/` (this folder is not committed to GitHub, so photos stay private) and the sheet into `eval/data/pieces.csv`.
- Run `pnpm eval` and look at `eval/out/report.html`. Wrong-looking densities usually mean a bubble, the piece touching the cup, or a misread display: re-weigh before trusting them.
