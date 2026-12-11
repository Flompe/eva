// Tankeobjekt enligt masterritningens kontrakt (s. 21) och kontrollerad svensk realisering.
import { sha256 } from "./hash.mjs";
import { displayName, verbForm } from "./lexicon.mjs";
import { parseClause, tokenize } from "./text.mjs";

export const THOUGHT_SCHEMA_VERSION = "lingua.thought/0.1";

// Ord som skulle införa obelagd relation, kvantifiering eller orsak.
export const FORBIDDEN_TOKENS = ["orsakar", "alltid", "aldrig", "därför", "eftersom", "måste"];

export function makeThought({ runId, corpusVersion, query, output }) {
  const symbolic = output.symbolic;
  const clause = symbolic?.clause ?? null;
  return {
    schema_version: THOUGHT_SCHEMA_VERSION,
    thought_id: sha256(`${runId}:${query.qid}`).slice(0, 16),
    run_id: runId,
    qid: query.qid,
    origin_operation: "rule:kb-exact-lookup-v1",
    corpus_version: corpusVersion,
    premises: symbolic?.premises ?? [],
    conclusion: clause
      ? { agent: clause.agent, verb: clause.verb, patient: clause.patient, polarity: clause.polarity, tense: clause.tense }
      : null,
    label: output.abstain_reason ? "ABSTAIN" : symbolic.label,
    relation_type: "agent_action_patient",
    polarity: clause?.polarity ?? null,
    modality: "uppgiftsbunden_verifiering",
    sources: [...new Set((symbolic?.premises ?? []).map((p) => p.source_id))],
    alternative: symbolic?.alternative?.length ? symbolic.alternative : null,
    confidence_method: "exact_symbolic_match",
    abstain_reason: output.abstain_reason ?? symbolic?.reason ?? null,
  };
}

// Vävaren (minimal): realiserar endast en belagd slutsats; annars ett uttryckligt avstående.
export function realize(thought, lexicon) {
  let text;
  if (thought.label === "SUPPORTED") {
    const c = thought.conclusion;
    text = `${displayName(c.agent)} ${verbForm(c.verb, c.tense)}${c.polarity === "neg" ? " inte" : ""} ${displayName(c.patient)}.`;
  } else {
    text = `Underlag saknas (${thought.abstain_reason}).`;
  }
  const checks = [];
  const forbidden = tokenize(text).filter((t) => FORBIDDEN_TOKENS.includes(t));
  checks.push({ check: "inga_obelagda_relationsord", ok: forbidden.length === 0, detail: forbidden });
  if (thought.label === "SUPPORTED") {
    const back = parseClause(text, lexicon);
    const c = thought.conclusion;
    const same =
      back.ok && back.agent === c.agent && back.verb === c.verb && back.patient === c.patient && back.polarity === c.polarity;
    checks.push({ check: "betydelse_bevarad_vid_omtolkning", ok: same });
    checks.push({ check: "har_premiss", ok: thought.premises.length > 0 });
  } else {
    checks.push({ check: "påstår_inte_slutsatsen", ok: !parseClause(text, lexicon).ok });
  }
  return { text, control: { ok: checks.every((c) => c.ok), checks } };
}
