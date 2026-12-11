// Mått: beslutsträffsäkerhet med avstående, MRR/Recall@k med medelrang vid lika, grupp-bootstrap.
import { makeRng } from "./hash.mjs";

const round = (x) => Math.round(x * 1e6) / 1e6;

// Avstående räknas som fel om det inte uttryckligen accepteras ("räkna fel även där modellen avstår").
export function decisionSummary(rows) {
  const n = rows.length;
  const answered = rows.filter((r) => r.prediction !== "ABSTAIN");
  const correct = rows.filter((r) => r.correct).length;
  const byCategory = {};
  for (const row of rows) {
    const c = byCategory[row.category] ?? { n: 0, correct: 0, abstained: 0 };
    c.n += 1;
    c.correct += row.correct ? 1 : 0;
    c.abstained += row.prediction === "ABSTAIN" ? 1 : 0;
    byCategory[row.category] = c;
  }
  for (const c of Object.values(byCategory)) {
    c.accuracy = round(c.correct / c.n);
  }
  return {
    n,
    correct,
    accuracy: round(correct / n),
    coverage: round(answered.length / n),
    selective_accuracy: answered.length ? round(answered.filter((r) => r.correct).length / answered.length) : null,
    by_category: byCategory,
  };
}

// Förväntad rang för bästa relevanta dokument; lika poäng delar rang (ingen gynnsam tie-break).
export function expectedRank(scores, relevantIds) {
  const relevant = new Set(relevantIds);
  const rounded = scores.map((s) => ({ id: s.id, score: Math.round(s.score * 1e9) / 1e9 }));
  const best = Math.max(...rounded.filter((s) => relevant.has(s.id)).map((s) => s.score));
  if (!Number.isFinite(best)) {
    return null;
  }
  const greater = rounded.filter((s) => s.score > best).length;
  const equal = rounded.filter((s) => s.score === best).length;
  return greater + (equal + 1) / 2;
}

export function retrievalSummary(rows) {
  const scored = rows.filter((r) => r.relevant_count > 0);
  if (!scored.length) {
    return null;
  }
  const rr = scored.map((r) => (r.rank ? 1 / r.rank : 0));
  return {
    n: scored.length,
    mrr: round(rr.reduce((a, b) => a + b, 0) / scored.length),
    recall_at_1: round(scored.filter((r) => r.rank && r.rank <= 1).length / scored.length),
    recall_at_5: round(scored.filter((r) => r.rank && r.rank <= 5).length / scored.length),
  };
}

// 95 % grupp-bootstrap (grupp = källfamilj) för skillnaden stat(a) − stat(b).
export function groupBootstrapDiff(rowsA, rowsB, stat, { iterations = 2000, seed = "LINGUA-001/bootstrap/v1" } = {}) {
  const groups = [...new Set(rowsA.map((r) => r.group))].sort();
  const byGroup = (rows) => new Map(groups.map((g) => [g, rows.filter((r) => r.group === g)]));
  const ga = byGroup(rowsA);
  const gb = byGroup(rowsB);
  const rng = makeRng(seed);
  const diffs = [];
  for (let i = 0; i < iterations; i++) {
    const sample = groups.map(() => rng.pick(groups));
    diffs.push(stat(sample.flatMap((g) => ga.get(g))) - stat(sample.flatMap((g) => gb.get(g))));
  }
  diffs.sort((x, y) => x - y);
  return {
    observed: round(stat(rowsA) - stat(rowsB)),
    ci95: [round(diffs[Math.floor(0.025 * iterations)]), round(diffs[Math.floor(0.975 * iterations)])],
    groups: groups.length,
    iterations,
  };
}

export const mrrOf = (rows) => {
  const scored = rows.filter((r) => r.relevant_count > 0);
  return scored.length ? scored.reduce((sum, r) => sum + (r.rank ? 1 / r.rank : 0), 0) / scored.length : 0;
};

// Väljer tröskel τ (poäng ≥ τ => SUPPORTED) som maximerar träffsäkerhet på kalibreringsmängden.
export function calibrateThreshold(pairs) {
  const candidates = [...new Set(pairs.map((p) => p.score))].sort((a, b) => a - b);
  candidates.push(Number.POSITIVE_INFINITY);
  let best = { threshold: candidates[0], accuracy: -1 };
  for (const t of candidates) {
    const correct = pairs.filter((p) => (p.score >= t) === p.positive).length;
    const accuracy = correct / pairs.length;
    if (accuracy > best.accuracy) {
      best = { threshold: t, accuracy };
    }
  }
  return { threshold: best.threshold, calibration_accuracy: round(best.accuracy), n: pairs.length };
}
