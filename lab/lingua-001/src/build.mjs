// Bygger och fryser C0: skriver data/*.jsonl och data/manifest.json.
// `node src/build.mjs --check` bygger om i minnet och jämför mot det frysta manifestet.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CORPUS_VERSION, GENERATOR_VERSION, generate, SEED, SPLITS } from "./generate.mjs";
import { sha256 } from "./hash.mjs";
import { LEXICON_VERSION } from "./lexicon.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "data");

const toJsonl = (records) => `${records.map((r) => JSON.stringify(r)).join("\n")}\n`;

export function buildDataset() {
  const { corpus, facts, queries, splitOf } = generate(SEED);
  const files = {
    "corpus.jsonl": toJsonl(corpus),
    "facts.jsonl": toJsonl(facts),
  };
  for (const split of [...SPLITS, "fixtures"]) {
    files[`queries/${split}.jsonl`] = toJsonl(queries.filter((q) => q.split === split));
  }

  const splits = {};
  for (const [familyId, split] of [...splitOf.entries()].sort()) {
    splits[split] = [...(splits[split] ?? []), familyId];
  }
  const fileEntries = Object.fromEntries(
    Object.entries(files).map(([path, content]) => [
      path,
      { sha256: sha256(content), bytes: Buffer.byteLength(content), records: content.trimEnd().split("\n").length },
    ])
  );
  const countBy = (items, key) =>
    items.reduce((acc, item) => ({ ...acc, [item[key]]: (acc[item[key]] ?? 0) + 1 }), {});

  const manifest = {
    manifest_version: "lingua-001-manifest/1",
    package: "LINGUA-001",
    corpus_version: CORPUS_VERSION,
    generator_version: GENERATOR_VERSION,
    lexicon_version: LEXICON_VERSION,
    seed: SEED,
    provenance: "C0 – helt syntetiskt, genererat av src/generate.mjs. Ingen privat data, inga EVA-poster, inga externa källor.",
    note: "facts.jsonl är facit och läses aldrig av armarna; den används bara för att skapa frågor och etiketter.",
    files: fileEntries,
    splits,
    split_hash: sha256(JSON.stringify(splits)),
    dataset_hash: sha256(Object.entries(fileEntries).map(([p, e]) => `${p}:${e.sha256}`).join("\n")),
    counts: {
      corpus_sentences: corpus.length,
      families: splitOf.size,
      queries_by_split: countBy(queries, "split"),
      queries_by_category: countBy(queries, "category"),
      negative_facts: facts.filter((f) => f.polarity === "neg").length,
    },
  };
  return { files, manifest };
}

function main() {
  const { files, manifest } = buildDataset();
  if (process.argv.includes("--check")) {
    const frozen = JSON.parse(readFileSync(join(DATA, "manifest.json"), "utf8"));
    const same = frozen.dataset_hash === manifest.dataset_hash && frozen.split_hash === manifest.split_hash;
    console.log(same ? `OK: ombyggnad identisk (${manifest.dataset_hash})` : "AVVIKELSE: ombyggnad matchar inte fryst manifest");
    process.exit(same ? 0 : 1);
  }
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(DATA, path)), { recursive: true });
    writeFileSync(join(DATA, path), content);
  }
  writeFileSync(join(DATA, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Fryst ${manifest.corpus_version}: dataset_hash=${manifest.dataset_hash}`);
  console.log(JSON.stringify(manifest.counts, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
