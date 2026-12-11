// Arm E – rollbindning + symboliskt tankekontrakt på samma språkdata.
// E_sym: strukturerade tripplar (auktoritativt facit). E_vsa: XOR-rollbindning i 1 000 bitar,
// som komprimerad kandidat att jämföras med tripplarna.
import { hammingDistance, packBits, seededBits } from "../hash.mjs";
import { parseClause } from "../text.mjs";

const ROLES = ["agent", "verb", "patient", "polarity"];
const tripleKey = (p) => `${p.agent}|${p.verb}|${p.patient}`;

function parseCorpus(docs, lexicon) {
  const parsed = [];
  const failures = [];
  for (const doc of docs) {
    const clause = parseClause(doc.text, lexicon);
    if (clause.ok) {
      parsed.push({ doc, clause });
    } else {
      failures.push({ id: doc.id, reason: clause.reason });
    }
  }
  return { parsed, failures };
}

// Rollmedveten överlapp: används endast för rangordning (MRR), inte för beslutet.
function roleOverlap(a, b) {
  return ROLES.filter((role) => a[role] === b[role]).length / ROLES.length;
}

export function createSymbolicArm(docs, lexicon) {
  const { parsed, failures } = parseCorpus(docs, lexicon);
  const kb = new Map();
  for (const entry of parsed) {
    const key = tripleKey(entry.clause);
    kb.set(key, [...(kb.get(key) ?? []), entry]);
  }
  const premiseOf = ({ doc }) => ({ sentence_id: doc.id, source_id: doc.source_id, span: doc.span, text: doc.text });

  return {
    name: "E_sym_tankekontrakt",
    description: "Rollparser (NAMN VERB [inte] NAMN) + exakt tripplookup med polaritet",
    storage: { triples: kb.size, corpus_parse_failures: failures.length },
    run(text) {
      const clause = parseClause(text, lexicon);
      if (!clause.ok) {
        return { abstain_reason: `${clause.reason}${clause.token ? `:${clause.token}` : ""}`, scores: [] };
      }
      const matches = kb.get(tripleKey(clause)) ?? [];
      const same = matches.filter((m) => m.clause.polarity === clause.polarity);
      const opposite = matches.filter((m) => m.clause.polarity !== clause.polarity);
      return {
        abstain_reason: null,
        scores: parsed.map((entry) => ({ id: entry.doc.id, score: roleOverlap(clause, entry.clause) })),
        symbolic: {
          label: same.length ? "SUPPORTED" : "NOT_SUPPORTED",
          clause,
          premises: same.map(premiseOf),
          alternative: opposite.map(premiseOf),
          reason: same.length ? null : opposite.length ? "CONTRADICTED" : "MISSING_PREMISE",
        },
      };
    },
  };
}

export function createVsaArm(docs, lexicon, { dims = 1000 } = {}) {
  const cache = new Map();
  const vec = (key) => {
    if (!cache.has(key)) {
      cache.set(key, seededBits(`LINGUA-001/vsa/v1/${key}`, dims));
    }
    return cache.get(key);
  };
  // Bunt av fyra bundna par + en fast tie-vektor (udda antal => ingen oavgjord bit).
  const encode = (clause) => {
    const parts = ROLES.map((role) => {
      const r = vec(`role/${role}`);
      const f = vec(`filler/${role}/${clause[role]}`);
      return r.map((bit, i) => bit ^ f[i]);
    });
    parts.push(vec("tie"));
    const bits = new Uint8Array(dims);
    for (let i = 0; i < dims; i++) {
      let ones = 0;
      for (const part of parts) {
        ones += part[i];
      }
      bits[i] = ones * 2 > parts.length ? 1 : 0;
    }
    return packBits(bits);
  };
  const { parsed, failures } = parseCorpus(docs, lexicon);
  const encoded = parsed.map(({ doc, clause }) => ({ id: doc.id, sig: encode(clause) }));

  return {
    name: "E_vsa_rollbindning",
    description: `XOR-rollbindning (agent/verb/patient/polaritet), ${dims} bitar, majoritetsbunt`,
    storage: { signature_bytes: encoded.length * (dims / 8), corpus_parse_failures: failures.length },
    run(text) {
      const clause = parseClause(text, lexicon);
      if (!clause.ok) {
        return { abstain_reason: `${clause.reason}${clause.token ? `:${clause.token}` : ""}`, scores: [] };
      }
      const query = encode(clause);
      return {
        abstain_reason: null,
        scores: encoded.map((doc) => ({ id: doc.id, score: 1 - hammingDistance(query, doc.sig) / dims })),
      };
    },
  };
}
