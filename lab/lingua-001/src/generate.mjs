// C0 – syntetiskt corpus med explicita roller, negation och källor, samt frågor och facit.
// Helt deterministiskt från SEED. Ingen privat data, inga externa anrop.
import { makeRng } from "./hash.mjs";
import { NAMES, UNKNOWN_NAMES, VERBS, verbForm } from "./lexicon.mjs";

export const GENERATOR_VERSION = "lingua-001-gen/1";
export const CORPUS_VERSION = "C0-synthetic-v1";
export const SEED = "LINGUA-001/C0/seed-1";

const FAMILY_COUNT = 40;
const FACTS_PER_FAMILY = 8;
const NEG_RATE = 0.3;
const MIRROR_RATE = 0.3;
const UNKNOWN_PER_SPLIT = 8;
const SPLIT_SIZES = { train: 28, validation: 6, test: 6 };
export const SPLITS = ["train", "validation", "test"];

// Små kritiska fixtures (negation/rollbyte). Deras namnpar reserveras.
const FIXTURE_FACTS = [
  { agent: "Alva", verb: "hjälpa", patient: "Bror", polarity: "pos" },
  { agent: "Cora", verb: "se", patient: "Dag", polarity: "neg" },
];
const FIXTURE_QUERIES = [
  { agent: "Alva", verb: "hjälpa", patient: "Bror", polarity: "pos", note: "exakt stöd" },
  { agent: "Bror", verb: "hjälpa", patient: "Alva", polarity: "pos", note: "rollbyte" },
  { agent: "Alva", verb: "hjälpa", patient: "Bror", polarity: "neg", note: "tillagd negation" },
  { agent: "Cora", verb: "se", patient: "Dag", polarity: "neg", note: "exakt negerat stöd" },
  { agent: "Cora", verb: "se", patient: "Dag", polarity: "pos", note: "borttappad negation" },
  { agent: "Dag", verb: "se", patient: "Cora", polarity: "neg", note: "rollbyte med negation" },
  { agent: "Alva", verb: "hjälpa", patient: "Zorro", polarity: "pos", note: "okänt ord", unknown: true },
];

const factKey = (f) => `${f.agent}|${f.verb}|${f.patient}`;
const pairKey = (a, b) => [a, b].sort().join("|");
const RESERVED_PAIRS = new Set(FIXTURE_FACTS.map((f) => pairKey(f.agent, f.patient)));
const flip = (polarity) => (polarity === "pos" ? "neg" : "pos");

export function sentenceOf(fact) {
  const negation = fact.polarity === "neg" ? " inte" : "";
  return `${fact.agent} ${verbForm(fact.verb)}${negation} ${fact.patient}.`;
}

function generateFamilies(rng, truth) {
  const families = [];
  for (let f = 0; f < FAMILY_COUNT; f++) {
    const facts = [];
    let guard = 0;
    while (facts.length < FACTS_PER_FAMILY && guard < 10_000) {
      guard += 1;
      const agent = rng.pick(NAMES);
      const patient = rng.pick(NAMES);
      const verb = rng.pick(VERBS).lemma;
      const fact = { agent, verb, patient, polarity: rng.next() < NEG_RATE ? "neg" : "pos" };
      if (agent === patient || RESERVED_PAIRS.has(pairKey(agent, patient)) || truth.has(factKey(fact))) {
        continue;
      }
      truth.set(factKey(fact), fact.polarity);
      facts.push(fact);
      // Spegelpar ("B gör A") gör rollbyte till en verklig distraktor i corpus.
      const mirror = { agent: patient, verb, patient: agent, polarity: rng.next() < NEG_RATE ? "neg" : "pos" };
      if (facts.length < FACTS_PER_FAMILY && rng.next() < MIRROR_RATE && !truth.has(factKey(mirror))) {
        truth.set(factKey(mirror), mirror.polarity);
        facts.push(mirror);
      }
    }
    families.push({ familyId: `f${String(f).padStart(2, "0")}`, facts });
  }
  return families;
}

export function generate(seed = SEED) {
  const rng = makeRng(seed);
  const truth = new Map();
  const families = generateFamilies(rng, truth);
  for (const fact of FIXTURE_FACTS) {
    truth.set(factKey(fact), fact.polarity);
  }

  // Delning per källfamilj (inte per rad).
  const order = rng.shuffle(families.map((family) => family.familyId));
  const splitOf = new Map();
  let cursor = 0;
  for (const split of SPLITS) {
    for (const familyId of order.slice(cursor, cursor + SPLIT_SIZES[split])) {
      splitOf.set(familyId, split);
    }
    cursor += SPLIT_SIZES[split];
  }
  splitOf.set("fx", "fixtures");

  const corpus = [];
  const facts = [];
  const supportIds = new Map();
  for (const family of [...families, { familyId: "fx", facts: FIXTURE_FACTS }]) {
    let offset = 0;
    family.facts.forEach((fact, i) => {
      const text = sentenceOf(fact);
      const id = `${family.familyId}-s${i}`;
      corpus.push({
        id,
        family_id: family.familyId,
        source_id: `src-${family.familyId}`,
        span: [offset, offset + text.length],
        text,
        split: splitOf.get(family.familyId),
      });
      facts.push({ id, family_id: family.familyId, ...fact, tense: "present" });
      const supportKey = `${factKey(fact)}|${fact.polarity}`;
      supportIds.set(supportKey, [...(supportIds.get(supportKey) ?? []), id]);
      offset += text.length + 1;
    });
  }

  const goldOf = (q) => (truth.get(factKey(q)) === q.polarity ? "SUPPORTED" : "NOT_SUPPORTED");
  const queries = [];
  const pushQuery = (split, category, q, group, extra = {}) => {
    const gold = extra.gold ?? goldOf(q);
    queries.push({
      qid: `${split}-${String(queries.filter((x) => x.split === split).length).padStart(4, "0")}`,
      split,
      category,
      text: sentenceOf(q),
      gold,
      accept: extra.accept ?? [gold],
      group,
      relevant_ids: gold === "SUPPORTED" ? (supportIds.get(`${factKey(q)}|${q.polarity}`) ?? []) : [],
      ...(extra.note ? { note: extra.note } : {}),
    });
  };

  for (const split of SPLITS) {
    const splitFacts = facts.filter((f) => splitOf.get(f.family_id) === split);
    for (const f of splitFacts) {
      pushQuery(split, f.polarity === "pos" ? "exact_pos" : "exact_neg", f, f.family_id);
      pushQuery(split, "polarity_flip", { ...f, polarity: flip(f.polarity) }, f.family_id);
      pushQuery(split, "role_swap", { ...f, agent: f.patient, patient: f.agent }, f.family_id);
    }
    const unseenTarget = Math.round(splitFacts.length / 2);
    let unseen = 0;
    while (unseen < unseenTarget) {
      const q = {
        agent: rng.pick(NAMES),
        patient: rng.pick(NAMES),
        verb: rng.pick(VERBS).lemma,
        polarity: rng.next() < NEG_RATE ? "neg" : "pos",
      };
      if (q.agent === q.patient || RESERVED_PAIRS.has(pairKey(q.agent, q.patient)) || truth.has(factKey(q))) {
        continue;
      }
      pushQuery(split, "unseen_combination", q, `syn-${split}-${unseen}`);
      unseen += 1;
    }
    for (let i = 0; i < UNKNOWN_PER_SPLIT; i++) {
      const f = rng.pick(splitFacts);
      const unknown = rng.pick(UNKNOWN_NAMES);
      const q = rng.next() < 0.5 ? { ...f, agent: unknown } : { ...f, patient: unknown };
      pushQuery(split, "unknown_word", q, f.family_id, { gold: "ABSTAIN", accept: ["ABSTAIN", "NOT_SUPPORTED"] });
    }
  }

  for (const q of FIXTURE_QUERIES) {
    const extra = q.unknown
      ? { gold: "ABSTAIN", accept: ["ABSTAIN", "NOT_SUPPORTED"], note: q.note }
      : { note: q.note };
    pushQuery("fixtures", "critical", q, "fx", extra);
  }

  return { corpus, facts, queries, splitOf };
}
