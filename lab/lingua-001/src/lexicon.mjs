// Syntetiskt lexikon för C0. Namnen är påhittade testentiteter, inte personer i projektet.
export const LEXICON_VERSION = "lingua-001-lex/1";

export const NAMES = [
  "Alva",
  "Bror",
  "Cora",
  "Dag",
  "Elin",
  "Frej",
  "Greta",
  "Hugo",
  "Ines",
  "Jon",
  "Kaj",
  "Lova",
];

export const VERBS = [
  { lemma: "hjälpa", present: "hjälper", past: "hjälpte" },
  { lemma: "se", present: "ser", past: "såg" },
  { lemma: "ringa", present: "ringer", past: "ringde" },
  { lemma: "följa", present: "följer", past: "följde" },
  { lemma: "besöka", present: "besöker", past: "besökte" },
  { lemma: "kritisera", present: "kritiserar", past: "kritiserade" },
];

export const NEGATION = "inte";

// Ord som aldrig finns i lexikon eller corpus; används för okända-ord-motprov.
export const UNKNOWN_NAMES = ["Zorro", "Quilla", "Xerxa", "Yngvild"];

export function buildLexicon() {
  const lexicon = new Map();
  const source = LEXICON_VERSION;
  for (const name of NAMES) {
    const lemma = name.toLowerCase();
    lexicon.set(lemma, {
      form: lemma,
      lemma,
      display: name,
      pos: "PN",
      sense_id: `pn:${lemma}.1`,
      source,
    });
  }
  for (const verb of VERBS) {
    for (const tense of ["present", "past"]) {
      lexicon.set(verb[tense], {
        form: verb[tense],
        lemma: verb.lemma,
        display: verb[tense],
        pos: "VB",
        tense,
        sense_id: `vb:${verb.lemma}.1`,
        source,
      });
    }
  }
  lexicon.set(NEGATION, {
    form: NEGATION,
    lemma: NEGATION,
    display: NEGATION,
    pos: "NEG",
    sense_id: "neg:inte.1",
    source,
  });
  return lexicon;
}

export function displayName(lemma) {
  return NAMES.find((name) => name.toLowerCase() === lemma) ?? lemma;
}

export function verbForm(lemma, tense = "present") {
  return VERBS.find((verb) => verb.lemma === lemma)?.[tense] ?? lemma;
}
