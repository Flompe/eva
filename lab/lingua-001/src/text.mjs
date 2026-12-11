// Tokenisering (Unicode NFC, gemener) och lemmatisering mot lexikonet.

export function tokenize(text) {
  return text
    .normalize("NFC")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// Okända ord behålls som sig själva; armarna avgör själva hur de hanteras.
export function lemmatize(text, lexicon) {
  return tokenize(text).map((token) => lexicon.get(token)?.lemma ?? token);
}

// Strikt satsparser för C0-mönstret: NAMN VERB [inte] NAMN.
// Avstår hellre än gissar: okänt ord eller annat mönster ger ok=false.
export function parseClause(text, lexicon) {
  const tokens = tokenize(text);
  const entries = tokens.map((token) => lexicon.get(token));
  const unknownIndex = entries.findIndex((entry) => !entry);
  if (unknownIndex !== -1) {
    return { ok: false, reason: "UNKNOWN_TOKEN", token: tokens[unknownIndex] };
  }
  const pattern = entries.map((entry) => entry.pos).join(" ");
  if (pattern !== "PN VB PN" && pattern !== "PN VB NEG PN") {
    return { ok: false, reason: "PARSE_FAIL", pattern };
  }
  return {
    ok: true,
    agent: entries[0].lemma,
    verb: entries[1].lemma,
    tense: entries[1].tense,
    polarity: entries.length === 4 ? "neg" : "pos",
    patient: entries.at(-1).lemma,
  };
}
