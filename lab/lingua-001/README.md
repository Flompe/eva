# LINGUA-001 – första leveranspaketet

Del av *LINGUA RESONANS – Masterritning v1.0* (12 dec 2026), etapp 1–2: syntetiskt corpus, fryst manifest,
baslinjer A/B/C/E, evalskript, råresultat, körjournal.

**Lins:** *Bär rollbindning information som samförekomst tappar?*

> Ingen privat data. Inga externa inferensanrop. Ingen förändring av EVA.
> Labbet importerar ingenting från appen och appen importerar ingenting härifrån.

## Köra

Inga beroenden – endast Node ≥ 20 (`node:crypto`, `node:test`). I sandboxen:

```bash
cd lab/lingua-001
docker run --rm -v "$PWD":/w -w /w node:22 sh -ec '
  node --test test/lingua.test.mjs   # enhetsprov
  node src/build.mjs --check         # bygg om C0 i minnet, jämför mot fryst manifest
  node src/eval.mjs                  # DEV-körning på valideringsdelen
'
```

`node src/build.mjs` (utan `--check`) skriver om `data/` – gör det bara när corpus medvetet ska versioneras.

## Innehåll

| Sökväg | Vad |
| --- | --- |
| `src/generate.mjs` | C0-generator: 40 källfamiljer × 8 satser + fixture-familj, roller, negation, källa och span |
| `src/build.mjs` | Fryser `data/` och skriver `manifest.json` (SHA-256 per fil, `dataset_hash`, `split_hash`) |
| `src/arms/` | A BM25 · B gles cosinus (IDF och PPMI) · C Frekvensorganet 1 000 bitar/Hamming · E rollbindning (symbolisk + VSA) |
| `src/thought.mjs` | Tankeobjekt enligt kontraktet (s. 21) och kontrollerad realisering (Vävaren, minimal) |
| `src/metrics.mjs` | Träffsäkerhet med avstående, MRR/Recall@k med delad rang vid lika poäng, grupp-bootstrap |
| `src/eval.mjs` | Verifierar manifestet, kalibrerar på train, utvärderar, skriver resultat och kvitto |
| `data/` | Fryst corpus, facit (`facts.jsonl`), frågor per delning |
| `results/validation/` | `raw.jsonl`, `summary.json`, `thoughts.jsonl`, `receipt.json` |
| `JOURNAL.md` | Körjournal |

## Uppgift och etiketter

Varje fråga är en svensk sats. Varje arm svarar `SUPPORTED`, `NOT_SUPPORTED` eller `ABSTAIN` utifrån corpus.
Kategorier: `exact_pos`, `exact_neg`, `polarity_flip` (tillagd/borttappad negation), `role_swap` (omvänd agent/objekt),
`unseen_combination`, `unknown_word` (där `ABSTAIN` eller `NOT_SUPPORTED` godtas) samt 7 små `critical`-fixtures.
Avstående räknas som fel om det inte uttryckligen godtas.

Armarna ser bara corpus-text och käll-ID. `facts.jsonl` är facit och läses aldrig av `eval.mjs`.
Alla armar har samma avstå-regel för okända ord (OMÄTT). Ordbaserade armar (A/B/C) beslutar med en tröskel
som kalibreras på **train** och rapporteras på **validation**.

## Delning och förseglat test

Delning per källfamilj: 28 train / 6 validation / 6 test. **Testdelen är förseglad.** Ritningen kräver en ny
arbetsorder innan testet låses och körs, så `eval.mjs` kör test endast med `--unseal-test=<arbetsorder-id>`, och
arbetsordern skrivs in i kvittot. Har testet en gång använts för utveckling ska det ersättas med en ny blind uppsättning.

## Läs resultaten rätt

- C0 är mallgenererat i exakt det mönster parsern kan läsa (`NAMN VERB [inte] NAMN`). E:s 100 % visar att
  rollbindning bär den information som säck-av-ord tappar *på denna uppgift*. Det är inte en mätning av allmän
  språkförmåga.
- Arm B och C kalibreras till tröskel 1,0 och fungerar då i praktiken som "samma ordmängd", vilket är just den
  svaghet ritningen förutsade (s. 9).
- Ej täckt ännu: synonymer, antonymer, utanför domän, källa mot stark association, tidsform, arm D (hybrid) och
  arm F (n-gram/neural). Inga tokenmängder i verkliga data är uppmätta.
