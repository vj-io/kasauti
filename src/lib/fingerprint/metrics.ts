// Verification metrics over similarity scores (higher = more alike; a pair is accepted when
// score ≥ threshold). Thresholds are taken from the observed scores, so results are exact for
// the sample and say nothing finer than 1 / (number of impostor pairs).

function sweep(genuine: number[], impostor: number[]) {
  const ts = [...new Set([...genuine, ...impostor])].sort((a, b) => a - b).concat(Infinity);
  return ts.map((threshold) => ({
    threshold,
    fmr: impostor.filter((s) => s >= threshold).length / impostor.length,
    fnmr: genuine.filter((s) => s < threshold).length / genuine.length,
  }));
}

/** True-match rate at the lowest threshold whose false-match rate is ≤ maxFmr. */
export function tmrAtFmr(genuine: number[], impostor: number[], maxFmr: number) {
  if (!genuine.length || !impostor.length) return null;
  const p = sweep(genuine, impostor).find((q) => q.fmr <= maxFmr)!; // Infinity always qualifies
  return { tmr: 1 - p.fnmr, threshold: p.threshold, fmr: p.fmr };
}

/** Equal error rate: the threshold where false-match and false-non-match rates are closest. */
export function equalErrorRate(genuine: number[], impostor: number[]) {
  if (!genuine.length || !impostor.length) return null;
  const best = sweep(genuine, impostor).reduce((a, q) => (Math.abs(q.fmr - q.fnmr) < Math.abs(a.fmr - a.fnmr) ? q : a));
  return { eer: (best.fmr + best.fnmr) / 2, threshold: best.threshold };
}
