// Arm C – Frekvensorganet: packade 1 000-bitars profiler och Hamming.
// t(c) ∈ {−1,+1}^1000 (versionerad SHA-ton); m(w) = sign(Σc f(w,c)·idf(c)·t(c)).
// Meningssignatur = majoritetsbuntning av ordsignaturer; oavgjort bryts av en fast ton.
import { hammingDistance, packBits, seededBits } from "../hash.mjs";
import { lemmatize } from "../text.mjs";
import { buildVocab, contextCounts, contextIdf, oovReason } from "./common.mjs";

export const TONE_VERSION = "LINGUA-001/tone/v1";

export function createHammingArm(docs, lexicon, { window = 2, dims = 1000 } = {}) {
  const vocab = buildVocab(docs);
  const counts = contextCounts(docs, window);
  const idf = contextIdf(docs);
  const toneCache = new Map();
  const tone = (key) => {
    if (!toneCache.has(key)) {
      toneCache.set(key, seededBits(`${TONE_VERSION}/${key}`, dims));
    }
    return toneCache.get(key);
  };

  const wordSignatures = new Map();
  for (const [word, row] of counts) {
    const acc = new Float64Array(dims);
    let any = false;
    for (const [ctx, n] of row) {
      const weight = n * idf(ctx);
      if (weight === 0) {
        continue;
      }
      any = true;
      const t = tone(`ctx/${ctx}`);
      for (let i = 0; i < dims; i++) {
        acc[i] += t[i] ? weight : -weight;
      }
    }
    if (!any) {
      continue; // nollprofil: ingen giltig signatur (OMÄTT)
    }
    const tie = tone(`word-tie/${word}`);
    wordSignatures.set(word, Uint8Array.from(acc, (v, i) => (v > 0 ? 1 : v < 0 ? 0 : tie[i])));
  }

  const sentenceTie = tone("sentence-tie");
  const sentenceSignature = (lemmas) => {
    const sigs = lemmas.map((lemma) => wordSignatures.get(lemma));
    if (sigs.some((sig) => !sig)) {
      return null;
    }
    const bits = new Uint8Array(dims);
    for (let i = 0; i < dims; i++) {
      let sum = 0;
      for (const sig of sigs) {
        sum += sig[i] ? 1 : -1;
      }
      bits[i] = sum > 0 ? 1 : sum < 0 ? 0 : sentenceTie[i];
    }
    return packBits(bits);
  };

  const docSignatures = docs.map((doc) => ({ id: doc.id, sig: sentenceSignature(doc.lemmas) }));

  return {
    name: "C_frekvens_hamming",
    description: `Frekvensorganet: ${dims}-bitars signaturer (${dims / 8} byte), Hamming-likhet 1 − dH`,
    storage: { signature_bytes: (wordSignatures.size + docSignatures.length) * (dims / 8) },
    run(text) {
      const lemmas = lemmatize(text, lexicon);
      const abstain = oovReason(lemmas, vocab);
      if (abstain) {
        return { abstain_reason: abstain, scores: [] };
      }
      const query = sentenceSignature(lemmas);
      if (!query) {
        return { abstain_reason: "OMÄTT:nollprofil", scores: [] };
      }
      return {
        abstain_reason: null,
        scores: docSignatures.map((doc) => ({
          id: doc.id,
          score: doc.sig ? 1 - hammingDistance(query, doc.sig) / dims : 0,
        })),
      };
    },
  };
}
