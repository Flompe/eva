// Enhetsprov för LINGUA-001:s deterministiska kärna. Kör: node --test test/lingua.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { createHammingArm } from "../src/arms/c-hamming.mjs";
import { prepareDocs } from "../src/arms/common.mjs";
import { createSymbolicArm } from "../src/arms/e-role.mjs";
import { buildDataset } from "../src/build.mjs";
import { hammingDistance, makeRng, packBits, seededBits } from "../src/hash.mjs";
import { buildLexicon } from "../src/lexicon.mjs";
import { expectedRank } from "../src/metrics.mjs";
import { parseClause } from "../src/text.mjs";
import { makeThought, realize } from "../src/thought.mjs";

const lexicon = buildLexicon();
const corpus = [
  { id: "d0", source_id: "s1", span: [0, 17], text: "Alva hjälper Bror." },
  { id: "d1", source_id: "s1", span: [18, 36], text: "Cora ser inte Dag." },
  { id: "d2", source_id: "s2", span: [0, 15], text: "Dag ringer Elin." },
];
const docs = prepareDocs(corpus, lexicon);

test("seedade bitar och slump är deterministiska", () => {
  assert.deepEqual(seededBits("k", 1000), seededBits("k", 1000));
  assert.notDeepEqual(seededBits("k", 1000), seededBits("j", 1000));
  assert.equal(makeRng("s").next(), makeRng("s").next());
});

test("1 000 bitar packas till 125 byte och Hamming är korrekt", () => {
  const a = packBits(seededBits("a", 1000));
  const b = packBits(seededBits("b", 1000));
  assert.equal(a.length, 125);
  assert.equal(hammingDistance(a, a), 0);
  assert.equal(hammingDistance(a, b), hammingDistance(b, a));
  assert.ok(hammingDistance(a, b) > 400 && hammingDistance(a, b) < 600);
});

test("parsern bevarar roller och negation och avstår vid okänt ord", () => {
  assert.deepEqual(parseClause("Cora ser inte Dag.", lexicon), {
    ok: true,
    agent: "cora",
    verb: "se",
    tense: "present",
    polarity: "neg",
    patient: "dag",
  });
  assert.equal(parseClause("Alva hjälper Zorro.", lexicon).reason, "UNKNOWN_TOKEN");
  assert.equal(parseClause("Alva Bror hjälper.", lexicon).reason, "PARSE_FAIL");
});

test("E_sym skiljer rollbyte och negation; säck-av-ord gör det inte", () => {
  const sym = createSymbolicArm(docs, lexicon);
  assert.equal(sym.run("Alva hjälper Bror.").symbolic.label, "SUPPORTED");
  assert.equal(sym.run("Bror hjälper Alva.").symbolic.reason, "MISSING_PREMISE");
  assert.equal(sym.run("Cora ser Dag.").symbolic.reason, "CONTRADICTED");
  const ham = createHammingArm(docs, lexicon);
  const top = (text) => Math.max(...ham.run(text).scores.map((s) => s.score));
  assert.equal(top("Bror hjälper Alva."), top("Alva hjälper Bror."));
});

test("realisering inför inga obelagda relationer och avstår utan stöd", () => {
  const sym = createSymbolicArm(docs, lexicon);
  const ok = makeThought({ runId: "r", corpusVersion: "c", query: { qid: "q1" }, output: sym.run("Alva hjälper Bror.") });
  assert.equal(realize(ok, lexicon).text, "Alva hjälper Bror.");
  assert.ok(realize(ok, lexicon).control.ok);
  assert.deepEqual(ok.sources, ["s1"]);
  const no = makeThought({ runId: "r", corpusVersion: "c", query: { qid: "q2" }, output: sym.run("Bror hjälper Alva.") });
  assert.equal(realize(no, lexicon).text, "Underlag saknas (MISSING_PREMISE).");
});

test("lika poäng delar rang", () => {
  const scores = [
    { id: "a", score: 1 },
    { id: "b", score: 1 },
    { id: "c", score: 0.5 },
  ];
  assert.equal(expectedRank(scores, ["a"]), 1.5);
  assert.equal(expectedRank(scores, ["c"]), 3);
});

test("corpus-bygget är reproducerbart", () => {
  assert.equal(buildDataset().manifest.dataset_hash, buildDataset().manifest.dataset_hash);
});
