// Arm B – exakt gles cosinus på samförekomstprofiler (IDF-viktad, eller PPMI).
// Meningsvektor = summan av ordens kontextprofiler (ordningsoberoende per konstruktion).
import { lemmatize } from "../text.mjs";
import { buildVocab, contextCounts, contextIdf, oovReason } from "./common.mjs";

function ppmiProfiles(counts) {
  let total = 0;
  const rowSum = new Map();
  const colSum = new Map();
  for (const [word, row] of counts) {
    for (const [ctx, n] of row) {
      total += n;
      rowSum.set(word, (rowSum.get(word) ?? 0) + n);
      colSum.set(ctx, (colSum.get(ctx) ?? 0) + n);
    }
  }
  const profiles = new Map();
  for (const [word, row] of counts) {
    const profile = new Map();
    for (const [ctx, n] of row) {
      const pmi = Math.log((n * total) / (rowSum.get(word) * colSum.get(ctx)));
      if (pmi > 0) {
        profile.set(ctx, pmi);
      }
    }
    profiles.set(word, profile);
  }
  return profiles;
}

function idfProfiles(counts, idf) {
  const profiles = new Map();
  for (const [word, row] of counts) {
    profiles.set(word, new Map([...row].map(([ctx, n]) => [ctx, n * idf(ctx)])));
  }
  return profiles;
}

function sumProfiles(lemmas, profiles) {
  const vector = new Map();
  for (const lemma of lemmas) {
    for (const [ctx, w] of profiles.get(lemma) ?? []) {
      vector.set(ctx, (vector.get(ctx) ?? 0) + w);
    }
  }
  let norm = 0;
  for (const w of vector.values()) {
    norm += w * w;
  }
  return { vector, norm: Math.sqrt(norm) };
}

function cosine(a, b) {
  if (a.norm === 0 || b.norm === 0) {
    return null;
  }
  const [small, large] = a.vector.size < b.vector.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [ctx, w] of small.vector) {
    dot += w * (large.vector.get(ctx) ?? 0);
  }
  return dot / (a.norm * b.norm);
}

export function createCosineArm(docs, lexicon, { window = 2, weighting = "idf" } = {}) {
  const vocab = buildVocab(docs);
  const counts = contextCounts(docs, window);
  const profiles = weighting === "ppmi" ? ppmiProfiles(counts) : idfProfiles(counts, contextIdf(docs));
  const docVectors = docs.map((doc) => ({ id: doc.id, ...sumProfiles(doc.lemmas, profiles) }));

  return {
    name: weighting === "ppmi" ? "B_ppmi_cosine" : "B_idf_cosine",
    description: `Gles cosinus, kontext ±${window} med positionsmärkning, vikt ${weighting.toUpperCase()}`,
    storage: { nonzero_entries: [...profiles.values()].reduce((sum, p) => sum + p.size, 0) },
    run(text) {
      const lemmas = lemmatize(text, lexicon);
      const abstain = oovReason(lemmas, vocab);
      if (abstain) {
        return { abstain_reason: abstain, scores: [] };
      }
      const query = sumProfiles(lemmas, profiles);
      if (query.norm === 0) {
        return { abstain_reason: "OMÄTT:nollprofil", scores: [] };
      }
      return {
        abstain_reason: null,
        scores: docVectors.map((doc) => ({ id: doc.id, score: cosine(query, doc) ?? 0 })),
      };
    },
  };
}
