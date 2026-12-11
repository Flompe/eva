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
    description: "Ord-/lemmamatchning, BM25 (k1=1.2, b=0.75), normaliserad mot frågans självpoäng",
    storage: { postings: index.reduce((sum, d) => sum + d.tf.size, 0) },
    run(text) {
      const lemmas = lemmatize(text, lexicon);
      const abstain = oovReason(lemmas, vocab);
      if (abstain) {
        return { abstain_reason: abstain, scores: [] };
      }
      // Normaliseras mot frågans självpoäng så att en tröskel blir jämförbar mellan frågor.
      const termScore = (lemma, f, length) => (idf(lemma) * f * (k1 + 1)) / (f + k1 * (1 - b + (b * length) / avgLength));
      const self = lemmas.reduce((sum, lemma) => sum + termScore(lemma, 1, lemmas.length), 0);
      const scores = index.map((doc) => {
        let score = 0;
        for (const lemma of lemmas) {
          const f = doc.tf.get(lemma);
          if (f) {
            score += termScore(lemma, f, doc.length);
          }
        }
        return { id: doc.id, score: self > 0 ? score / self : 0 };
      });
      return { abstain_reason: null, scores };
    },
  };
}
