// LINGUA-001 utvärdering. Standard: utvecklingskörning på valideringsdelen.
// Testdelen är förseglad och körs bara med --unseal-test=<arbetsorder-id> (ny arbetsorder krävs).
//
//   node src/eval.mjs                       # validering (DEV)
//   node src/eval.mjs --unseal-test=WO-123  # låst test, endast med arbetsorder
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { dirname, join, relative } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { createBm25Arm } from "./arms/a-bm25.mjs";
import { createCosineArm } from "./arms/b-cosine.mjs";
import { createHammingArm } from "./arms/c-hamming.mjs";
import { prepareDocs } from "./arms/common.mjs";
import { createSymbolicArm, createVsaArm } from "./arms/e-role.mjs";
import { sha256 } from "./hash.mjs";
import { buildLexicon } from "./lexicon.mjs";
import {
  calibrateThreshold,
  decisionSummary,
  expectedRank,
  groupBootstrapDiff,
  mrrOf,
  retrievalSummary,
} from "./metrics.mjs";
import { makeThought, realize } from "./thought.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "data");
const BASELINES = ["A_bm25", "B_idf_cosine", "B_ppmi_cosine", "C_frekvens_hamming"];

const readJsonl = (path) =>
  readFileSync(path, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line));
const toJsonl = (records) => `${records.map((r) => JSON.stringify(r)).join("\n")}\n`;
const roundScore = (s) => Math.round(s * 1e9) / 1e9;

function parseArgs(argv) {
  const unseal = argv.find((a) => a.startsWith("--unseal-test="))?.split("=")[1];
  return { split: unseal ? "test" : "validation", workOrder: unseal ?? null };
}

// Vägrar köra om de frysta filerna inte matchar manifestet.
function verifyManifest() {
  const manifest = JSON.parse(readFileSync(join(DATA, "manifest.json"), "utf8"));
  for (const [path, entry] of Object.entries(manifest.files)) {
    const actual = sha256(readFileSync(join(DATA, path), "utf8"));
    if (actual !== entry.sha256) {
      throw new Error(`Manifestavvikelse för ${path}: ${actual} ≠ ${entry.sha256}`);
    }
  }
  return manifest;
}

function codeHash() {
  const walk = (dir) =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : e.name.endsWith(".mjs") ? [join(dir, e.name)] : []
    );
  const files = walk(join(ROOT, "src")).sort();
  return sha256(files.map((f) => `${relative(ROOT, f)}\n${readFileSync(f, "utf8")}`).join("\n"));
}

function decide(output, threshold) {
  if (output.abstain_reason) {
    return "ABSTAIN";
  }
  if (output.symbolic) {
    return output.symbolic.label;
  }
  const top = Math.max(...output.scores.map((s) => roundScore(s.score)));
  return top >= threshold ? "SUPPORTED" : "NOT_SUPPORTED";
}

function topOf(scores) {
  let best = null;
  for (const s of scores) {
    if (!best || s.score > best.score) {
      best = s;
    }
  }
  return best ? { id: best.id, score: roundScore(best.score) } : null;
}

function evaluate(arm, queries, threshold) {
  const rows = [];
  const outputs = [];
  let elapsed = 0;
  for (const q of queries) {
    const t0 = performance.now();
    const output = arm.run(q.text);
    elapsed += performance.now() - t0;
    const prediction = decide(output, threshold);
    const top = topOf(output.scores);
    rows.push({
      arm: arm.name,
      qid: q.qid,
      split: q.split,
      category: q.category,
      group: q.group,
      gold: q.gold,
      prediction,
      correct: q.accept.includes(prediction),
      abstain_reason: output.abstain_reason ?? output.symbolic?.reason ?? null,
      top_id: top?.id ?? null,
      top_score: top?.score ?? null,
      relevant_count: q.relevant_ids.length,
      rank: q.relevant_ids.length && output.scores.length ? expectedRank(output.scores, q.relevant_ids) : null,
    });
    outputs.push(output);
  }
  return { rows, outputs, meanLatencyMs: elapsed / queries.length };
}

function calibrate(arm, trainQueries) {
  if (arm.name.startsWith("E_sym")) {
    return { threshold: null, note: "symboliskt beslut, ingen tröskel" };
  }
  const pairs = [];
  for (const q of trainQueries) {
    if (q.gold === "ABSTAIN") {
      continue;
    }
    const output = arm.run(q.text);
    if (output.abstain_reason) {
      continue;
    }
    pairs.push({ score: topOf(output.scores).score, positive: q.gold === "SUPPORTED" });
  }
  return calibrateThreshold(pairs);
}

function main() {
  const { split, workOrder } = parseArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();
  const manifest = verifyManifest();
  const code_hash = codeHash();
  const lexicon = buildLexicon();
  // Armarna ser bara corpus-text och käll-ID; facts.jsonl (facit) läses aldrig här.
  const docs = prepareDocs(readJsonl(join(DATA, "corpus.jsonl")), lexicon);
  const train = readJsonl(join(DATA, "queries/train.jsonl"));
  const evalQueries = readJsonl(join(DATA, `queries/${split}.jsonl`));
  const fixtures = readJsonl(join(DATA, "queries/fixtures.jsonl"));
  const run_id = sha256(`${code_hash}:${manifest.dataset_hash}:${split}:${manifest.seed}`).slice(0, 16);

  let peakRss = process.memoryUsage().rss;
  const arms = [
    createBm25Arm(docs, lexicon),
    createCosineArm(docs, lexicon, { weighting: "idf" }),
    createCosineArm(docs, lexicon, { weighting: "ppmi" }),
    createHammingArm(docs, lexicon),
    createSymbolicArm(docs, lexicon),
    createVsaArm(docs, lexicon),
  ];

  const allRows = [];
  const armSummaries = {};
  const latency = {};
  const thoughts = [];
  for (const arm of arms) {
    const calibration = calibrate(arm, train);
    const threshold = calibration.threshold ?? Number.NaN;
    const res = evaluate(arm, evalQueries, threshold);
    const fx = evaluate(arm, fixtures, threshold);
    allRows.push(...res.rows, ...fx.rows);
    latency[arm.name] = Math.round(res.meanLatencyMs * 1000) / 1000;
    armSummaries[arm.name] = {
      description: arm.description,
      calibration: {
        ...calibration,
        threshold: Number.isFinite(calibration.threshold) ? calibration.threshold : calibration.threshold === null ? null : "∞",
      },
      decisions: decisionSummary(res.rows),
      retrieval: retrievalSummary(res.rows),
      critical_fixtures: {
        passed: fx.rows.filter((r) => r.correct).length,
        total: fx.rows.length,
        failed: fx.rows.filter((r) => !r.correct).map((r) => `${r.qid} (${r.gold} → ${r.prediction})`),
      },
      storage: arm.storage,
    };
    if (arm.name.startsWith("E_sym")) {
      [...evalQueries, ...fixtures].forEach((q, i) => {
        const output = [...res.outputs, ...fx.outputs][i];
        const thought = makeThought({ runId: run_id, corpusVersion: manifest.corpus_version, query: q, output });
        thoughts.push({ ...thought, realization: realize(thought, lexicon) });
      });
    }
    peakRss = Math.max(peakRss, process.memoryUsage().rss);
  }

  const splitRows = (name) => allRows.filter((r) => r.arm === name && r.split === split);
  const strongest = BASELINES.reduce((best, name) => (mrrOf(splitRows(name)) > mrrOf(splitRows(best)) ? name : best));
  const accOf = (rows) => rows.filter((r) => r.correct).length / rows.length;
  const comparisons = {
    strongest_baseline_by_mrr: strongest,
    mrr_E_sym_minus_baseline: groupBootstrapDiff(splitRows("E_sym_tankekontrakt"), splitRows(strongest), mrrOf),
    accuracy_E_sym_minus_baseline: groupBootstrapDiff(splitRows("E_sym_tankekontrakt"), splitRows(strongest), accOf),
    accuracy_E_vsa_minus_baseline: groupBootstrapDiff(splitRows("E_vsa_rollbindning"), splitRows(strongest), accOf),
  };
  const eSym = armSummaries.E_sym_tankekontrakt;
  const realizationFailures = thoughts.filter((t) => !t.realization.control.ok).map((t) => t.qid);
  const summary = {
    package: "LINGUA-001",
    status:
      split === "test"
        ? `LÅST TEST – arbetsorder ${workOrder}`
        : "DEV – olåst utvecklingskörning på valideringsdelen. Inte LR-01. Testdelen är orörd.",
    split,
    run_id,
    corpus_version: manifest.corpus_version,
    dataset_hash: manifest.dataset_hash,
    split_hash: manifest.split_hash,
    code_hash,
    arms: armSummaries,
    comparisons,
    realization: { thoughts: thoughts.length, control_failures: realizationFailures },
    acceptance_preview: {
      note: "Ritningens arbetsförslag (s. 17). Inte beslutade trösklar; utvärderat på DEV-data.",
      mrr_delta_ge_0_03_with_ci_above_0:
        comparisons.mrr_E_sym_minus_baseline.observed >= 0.03 && comparisons.mrr_E_sym_minus_baseline.ci95[0] > 0,
      E_sym_all_critical_fixtures: eSym.critical_fixtures.passed === eSym.critical_fixtures.total,
      E_sym_composition_accuracy_ge_0_95: eSym.decisions.accuracy >= 0.95,
      not_covered: [
        "synonymer utan överlapp",
        "antonymer med liknande kontext",
        "utanför domän",
        "källa som motsäger stark association",
        "tidsform (endast presens i C0)",
        "arm D (hybrid) och F (n-gram/neural)",
      ],
    },
  };

  const outDir = join(ROOT, "results", split);
  mkdirSync(outDir, { recursive: true });
  const rawContent = toJsonl(allRows);
  const summaryContent = `${JSON.stringify(summary, null, 2)}\n`;
  const thoughtsContent = toJsonl(thoughts);
  writeFileSync(join(outDir, "raw.jsonl"), rawContent);
  writeFileSync(join(outDir, "summary.json"), summaryContent);
  writeFileSync(join(outDir, "thoughts.jsonl"), thoughtsContent);

  const receipt = {
    receipt_version: "lingua-001-receipt/1",
    run_id,
    work_order: workOrder,
    started_at: startedAt,
    finished_at: new Date().toISOString(),
    code_hash,
    dataset_hash: manifest.dataset_hash,
    split_hash: manifest.split_hash,
    seed: manifest.seed,
    runtime: { node: process.version, platform: platform(), arch: arch() },
    test_counts: { [split]: evalQueries.length, fixtures: fixtures.length, calibration_train: train.length },
    raw_outcomes: "raw.jsonl",
    failures: Object.fromEntries(
      Object.entries(armSummaries).map(([name, s]) => [name, s.decisions.n - s.decisions.correct])
    ),
    mean_latency_ms_per_query: latency,
    peak_rss_bytes: peakRss,
    external_calls: 0,
    output_hash: sha256(rawContent + summaryContent + thoughtsContent),
  };
  writeFileSync(join(outDir, "receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`);

  console.log(`${summary.status}\nrun_id=${run_id} output_hash=${receipt.output_hash}\n`);
  console.log("arm                    acc    cov    MRR    R@1    kritiska");
  for (const [name, s] of Object.entries(armSummaries)) {
    const r = s.retrieval;
    console.log(
      `${name.padEnd(22)} ${s.decisions.accuracy.toFixed(3)}  ${s.decisions.coverage.toFixed(3)}  ${r ? r.mrr.toFixed(3) : "  -  "}  ${r ? r.recall_at_1.toFixed(3) : "  -  "}  ${s.critical_fixtures.passed}/${s.critical_fixtures.total}`
    );
  }
}

main();
