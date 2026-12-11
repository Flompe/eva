// Gemensamt för armarna: dokumentförberedelse, ordförråd, avstå-grind och kontextprofiler.
import { lemmatize } from "../text.mjs";

export function prepareDocs(corpus, lexicon) {
  return corpus.map((record) => ({ ...record, lemmas: lemmatize(record.text, lexicon) }));
}

export function buildVocab(docs) {
  return new Set(docs.flatMap((doc) => doc.lemmas));
}

// Samma avstå-regel för alla ordbaserade armar: ett ord utan underlag i corpus = OMÄTT.
export function oovReason(lemmas, vocab) {
  const unknown = lemmas.find((lemma) => !vocab.has(lemma));
  return unknown ? `UNKNOWN_TOKEN:${unknown}` : null;
}

// f(w,c): samförekomster inom meningen, separata vänster-/högerpositioner (±window).
export function contextCounts(docs, window) {
  const counts = new Map();
  for (const doc of docs) {
    doc.lemmas.forEach((word, i) => {
      for (let off = -window; off <= window; off++) {
        const j = i + off;
        if (off === 0 || j < 0 || j >= doc.lemmas.length) {
          continue;
        }
        const ctx = `${off > 0 ? "+" : ""}${off}:${doc.lemmas[j]}`;
        const row = counts.get(word) ?? new Map();
        row.set(ctx, (row.get(ctx) ?? 0) + 1);
        counts.set(word, row);
      }
    });
  }
  return counts;
}

// idf(c) = log(N / df(lemma i c)), dokumentfrekvens över meningar.
export function contextIdf(docs) {
  const df = new Map();
  for (const doc of docs) {
    for (const lemma of new Set(doc.lemmas)) {
      df.set(lemma, (df.get(lemma) ?? 0) + 1);
    }
  }
  return (ctx) => Math.log(docs.length / (df.get(ctx.slice(ctx.indexOf(":") + 1)) ?? docs.length));
}
