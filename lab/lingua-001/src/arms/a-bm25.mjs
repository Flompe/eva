// Arm A – ord-/lemmamatchning med BM25 över samma källor.
import { lemmatize } from "../text.mjs";
import { buildVocab, oovReason } from "./common.mjs";

export function createBm25Arm(docs, lexicon, { k1 = 1.2, b = 0.75 } = {}) {
  const vocab = buildVocab(docs);
  const df = new Map();
  let totalLength = 0;
  const index = docs.map((doc) => {
    const tf = new Map();
    for (const lemma of doc.lemmas) {
      tf.set(lemma, (tf.get(lemma) ?? 0) + 1);
    }
    for (const lemma of tf.keys()) {
      df.set(lemma, (df.get(lemma) ?? 0) + 1);
    }
    totalLength += doc.lemmas.length;
    return { id: doc.id, tf, length: doc.lemmas.length };
  });
  const avgLength = totalLength / docs.length;
  const idf = (lemma) => {
    const n = df.get(lemma) ?? 0;
    return Math.log(1 + (docs.length - n + 0.5) / (n + 0.5));
  };

  return {
    name: "A_bm25",
    description: "Ord-/lemmamatchning, BM25 (k1=1.2, b=0.75)",
    storage: { postings: index.reduce((sum, d) => sum + d.tf.size, 0) },
    run(text) {
      const lemmas = lemmatize(text, lexicon);
      const abstain = oovReason(lemmas, vocab);
      if (abstain) {
        return { abstain_reason: abstain, scores: [] };
      }
      const scores = index.map((doc) => {
        let score = 0;
        for (const lemma of lemmas) {
          const f = doc.tf.get(lemma);
          if (f) {
            score += (idf(lemma) * f * (k1 + 1)) / (f + k1 * (1 - b + (b * doc.length) / avgLength));
          }
        }
        return { id: doc.id, score };
      });
      return { abstain_reason: null, scores };
    },
  };
}
