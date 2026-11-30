// One template per Reason.code, filled with Reason.params by t(locale, "reason.<code>", params).
// Hindi and Kannada are machine-drafted, spoken register, and need native review before launch.
// Slots use the param names the verdict engine (src/lib/verdict/fuse.ts) sends; REASON_PARAMS
// lists them and src/lib/i18n/dicts.test.ts fails if a template uses any other name.
// Render reasons with reasonText(), not t() directly: it localises params that hold an Outcome code.
import type { Locale, Reason } from "@/lib/types";
import { common } from "./common";
import type { Dicts } from "./index"; // type only: a runtime import of ./index would be a cycle (index imports this file)

type Code = Reason["code"];
const DENSITY = ["densityGcm3", "densityLowGcm3", "densityHighGcm3", "rangeLowGcm3", "rangeHighGcm3", "baseLowGcm3", "baseHighGcm3", "declaredKarat"];
const SURFACE = ["surfaceIndex", "goldSurfaceLowIndex", "goldSurfaceHighIndex"];

export const REASON_PARAMS: Record<Code, string[]> = {
  density_in_range: DENSITY,
  density_below_range: DENSITY,
  density_above_range: DENSITY,
  density_base_metal: DENSITY,
  density_between: DENSITY,
  probe_surface_gold: SURFACE,
  probe_surface_not_gold: SURFACE,
  probe_depth_mismatch: ["surfaceIndex", "depthIndex"],
  probe_ferromagnetic: [],
  stones_declared: [],
  too_light: ["weightAirG", "minWeightG"],
  uncertainty_wide: ["twoSigmaGcm3", "gapGcm3", "leadingOutcome", "leadingProbability", "runnerUpOutcome", "runnerUpProbability", "thresholdProbability"],
  hollow_declared: [],
  probe_simulated: [],
  weight_typed: [],
};
export const REASON_CODES = Object.keys(REASON_PARAMS) as Code[];
const OUTCOME_PARAMS = ["leadingOutcome", "runnerUpOutcome"];

/** One reason as text in the locale; Outcome-code params become localised outcome names. */
export function reasonText(locale: Locale, r: Pick<Reason, "code" | "params">): string {
  const params = { ...r.params };
  for (const k of OUTCOME_PARAMS) {
    const key = `outcome.${params[k]}`;
    if (typeof params[k] === "string") params[k] = common[locale][key] ?? common.en[key] ?? params[k];
  }
  const key = `reason.${r.code}`;
  let s = reasons[locale][key] ?? reasons.en[key] ?? key; // same fallback and fill as t() in ./index
  for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export const reasons: Dicts = {
  en: {
    "reason.density_in_range": "Density {densityGcm3} g/cm³ is inside the {declaredKarat}K band ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.density_below_range": "Density {densityGcm3} g/cm³ is far below the {declaredKarat}K band ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.density_above_range": "Density {densityGcm3} g/cm³ is above the {declaredKarat}K band ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.density_base_metal": "Density {densityGcm3} g/cm³ is in the base-metal range ({baseLowGcm3}–{baseHighGcm3}): brass, copper or silver.",
    "reason.density_between": "Density {densityGcm3} g/cm³ is between base metal and the {declaredKarat}K band ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.probe_surface_gold": "Probe: the surface reads like gold (index {surfaceIndex}).",
    "reason.probe_surface_not_gold": "Probe: the surface does not read like gold (index {surfaceIndex}; gold reads {goldSurfaceLowIndex}–{goldSurfaceHighIndex}).",
    "reason.probe_depth_mismatch": "Probe: inside reads {depthIndex}, surface reads {surfaceIndex}. The core differs from the surface.",
    "reason.probe_ferromagnetic": "Probe: the core is magnetic. Karat gold never is.",
    "reason.stones_declared": "Stones or other non-metal parts make density meaningless.",
    "reason.too_light": "Weighs {weightAirG} g, under {minWeightG} g: too light to judge by density.",
    "reason.uncertainty_wide": "Not sure enough to decide. Most likely: {leadingOutcome}; next: {runnerUpOutcome} (density uncertainty ±{twoSigmaGcm3} g/cm³).",
    "reason.hollow_declared": "The piece was declared possibly hollow.",
    "reason.probe_simulated": "The probe reading is simulated, not measured.",
    "reason.weight_typed": "A weight was typed by hand, not read from the scale photo.",
  },
  hi: {
    "reason.density_in_range": "घनत्व {densityGcm3} g/cm³ है, {declaredKarat} कैरेट की सीमा ({rangeLowGcm3}–{rangeHighGcm3}) के अंदर।",
    "reason.density_below_range": "घनत्व {densityGcm3} g/cm³ है, {declaredKarat} कैरेट की सीमा ({rangeLowGcm3}–{rangeHighGcm3}) से बहुत कम।",
    "reason.density_above_range": "घनत्व {densityGcm3} g/cm³ है, {declaredKarat} कैरेट की सीमा ({rangeLowGcm3}–{rangeHighGcm3}) से ज़्यादा।",
    "reason.density_base_metal": "घनत्व {densityGcm3} g/cm³ है, सस्ती धातु की सीमा ({baseLowGcm3}–{baseHighGcm3}) में: पीतल, ताँबा या चाँदी।",
    "reason.density_between": "घनत्व {densityGcm3} g/cm³ है, सस्ती धातु और {declaredKarat} कैरेट की सीमा ({rangeLowGcm3}–{rangeHighGcm3}) के बीच।",
    "reason.probe_surface_gold": "प्रोब: ऊपरी सतह सोने जैसी है (इंडेक्स {surfaceIndex})।",
    "reason.probe_surface_not_gold": "प्रोब: ऊपरी सतह सोने जैसी नहीं है (इंडेक्स {surfaceIndex}; सोना {goldSurfaceLowIndex}–{goldSurfaceHighIndex} पढ़ता है)।",
    "reason.probe_depth_mismatch": "प्रोब: अंदर {depthIndex} पढ़ता है, सतह {surfaceIndex}। अंदर की धातु सतह से अलग है।",
    "reason.probe_ferromagnetic": "प्रोब: अंदर चुंबकीय धातु है। कैरेट सोना कभी चुंबकीय नहीं होता।",
    "reason.stones_declared": "नग या दूसरी गैर-धातु चीज़ों के कारण घनत्व से कुछ पता नहीं चलता।",
    "reason.too_light": "वज़न {weightAirG} g है, {minWeightG} g से कम: घनत्व से जाँचने के लिए बहुत हल्का।",
    "reason.uncertainty_wide": "पक्का कहने लायक भरोसा नहीं। सबसे ज़्यादा संभावना: {leadingOutcome}; उसके बाद: {runnerUpOutcome} (घनत्व में ±{twoSigmaGcm3} g/cm³ का फ़र्क हो सकता है)।",
    "reason.hollow_declared": "बताया गया था कि यह खोखला हो सकता है।",
    "reason.probe_simulated": "प्रोब की रीडिंग सिम्युलेटेड है, असली माप नहीं।",
    "reason.weight_typed": "एक वज़न हाथ से टाइप किया गया, स्केल की फ़ोटो से नहीं पढ़ा गया।",
  },
  kn: {
    "reason.density_in_range": "ಸಾಂದ್ರತೆ {densityGcm3} g/cm³, {declaredKarat} ಕ್ಯಾರೆಟ್ ವ್ಯಾಪ್ತಿಯ ಒಳಗೆ ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.density_below_range": "ಸಾಂದ್ರತೆ {densityGcm3} g/cm³, {declaredKarat} ಕ್ಯಾರೆಟ್ ವ್ಯಾಪ್ತಿಗಿಂತ ತುಂಬಾ ಕಡಿಮೆ ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.density_above_range": "ಸಾಂದ್ರತೆ {densityGcm3} g/cm³, {declaredKarat} ಕ್ಯಾರೆಟ್ ವ್ಯಾಪ್ತಿಗಿಂತ ಹೆಚ್ಚು ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.density_base_metal": "ಸಾಂದ್ರತೆ {densityGcm3} g/cm³, ಅಗ್ಗದ ಲೋಹದ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ ({baseLowGcm3}–{baseHighGcm3}): ಹಿತ್ತಾಳೆ, ತಾಮ್ರ ಅಥವಾ ಬೆಳ್ಳಿ.",
    "reason.density_between": "ಸಾಂದ್ರತೆ {densityGcm3} g/cm³, ಅಗ್ಗದ ಲೋಹ ಮತ್ತು {declaredKarat} ಕ್ಯಾರೆಟ್ ವ್ಯಾಪ್ತಿಯ ನಡುವೆ ({rangeLowGcm3}–{rangeHighGcm3}).",
    "reason.probe_surface_gold": "ಪ್ರೋಬ್: ಮೇಲ್ಮೈ ಚಿನ್ನದಂತೆ ಇದೆ (ಸೂಚ್ಯಂಕ {surfaceIndex}).",
    "reason.probe_surface_not_gold": "ಪ್ರೋಬ್: ಮೇಲ್ಮೈ ಚಿನ್ನದಂತೆ ಇಲ್ಲ (ಸೂಚ್ಯಂಕ {surfaceIndex}; ಚಿನ್ನ {goldSurfaceLowIndex}–{goldSurfaceHighIndex}).",
    "reason.probe_depth_mismatch": "ಪ್ರೋಬ್: ಒಳಗೆ {depthIndex}, ಮೇಲ್ಮೈ {surfaceIndex}. ಒಳಗಿನ ಲೋಹ ಮೇಲ್ಮೈಗಿಂತ ಬೇರೆ.",
    "reason.probe_ferromagnetic": "ಪ್ರೋಬ್: ಒಳಗೆ ಕಾಂತೀಯ ಲೋಹ ಇದೆ. ಕ್ಯಾರೆಟ್ ಚಿನ್ನ ಎಂದೂ ಕಾಂತೀಯವಲ್ಲ.",
    "reason.stones_declared": "ಕಲ್ಲು ಅಥವಾ ಲೋಹವಲ್ಲದ ಭಾಗಗಳಿಂದ ಸಾಂದ್ರತೆಗೆ ಅರ್ಥವಿಲ್ಲ.",
    "reason.too_light": "ತೂಕ {weightAirG} g, {minWeightG} g ಗಿಂತ ಕಡಿಮೆ: ಸಾಂದ್ರತೆಯಿಂದ ಪರೀಕ್ಷಿಸಲು ತುಂಬಾ ಹಗುರ.",
    "reason.uncertainty_wide": "ತೀರ್ಮಾನಕ್ಕೆ ಸಾಕಷ್ಟು ಖಚಿತತೆ ಇಲ್ಲ. ಹೆಚ್ಚು ಸಾಧ್ಯತೆ: {leadingOutcome}; ನಂತರ: {runnerUpOutcome} (ಸಾಂದ್ರತೆಯಲ್ಲಿ ±{twoSigmaGcm3} g/cm³ ಅನಿಶ್ಚಿತತೆ).",
    "reason.hollow_declared": "ಇದು ಟೊಳ್ಳಾಗಿರಬಹುದು ಎಂದು ಹೇಳಲಾಗಿತ್ತು.",
    "reason.probe_simulated": "ಪ್ರೋಬ್ ರೀಡಿಂಗ್ ಸಿಮ್ಯುಲೇಟೆಡ್, ನಿಜವಾದ ಅಳತೆ ಅಲ್ಲ.",
    "reason.weight_typed": "ಒಂದು ತೂಕವನ್ನು ಕೈಯಿಂದ ಟೈಪ್ ಮಾಡಲಾಗಿದೆ, ತಕ್ಕಡಿ ಫೋಟೋದಿಂದ ಓದಿಲ್ಲ.",
  },
};
