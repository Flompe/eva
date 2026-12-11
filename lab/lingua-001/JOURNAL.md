# Körjournal – LINGUA-001

## 2026-12-11 · DEV-körning 1 (validering, olåst)

**Mandat:** byggbegäran "Bygg LINGUA-001" utifrån Masterritning v1.0. Ingen arbetsorder för låst test, så testdelen
är **inte** körd.

**Frysning**

- corpus_version `C0-synthetic-v1`, seed `LINGUA-001/C0/seed-1`
- dataset_hash `cd6bdd35dc6c026c076356207eadaeff7f5b89a1a9cd813b0841a5c84ca8aa67`
- split_hash `0d64e27855c7aafea03c313805c7d4e354e4fbda5bb034663abdfee58839b47b`
- 322 satser (95 negerade), 41 källfamiljer; frågor: train 792, validation 176, test 176 (förseglat), fixtures 7
- `build.mjs --check`: ombyggnad byte-identisk

**Körning** · run_id `df74e9bac37afa74` · code_hash `1c7d39be…fdbfd0f` · Node v22.24.0 linux/x64 ·
0 externa anrop · peak RSS ≈ 116 MiB · output_hash `2c851efa…8952e`

| Arm | Träffsäkerhet | Täckning | MRR | R@1 | Kritiska |
| --- | --- | --- | --- | --- | --- |
| A BM25 | 0,750 | 0,955 | 0,818 | 0,455 | 5/7 |
| B IDF-cosinus | 0,750 | 0,955 | 0,818 | 0,455 | 5/7 |
| B PPMI-cosinus | 0,750 | 0,955 | 0,818 | 0,455 | 5/7 |
| C Frekvensorganet (Hamming) | 0,750 | 0,955 | 0,818 | 0,455 | 5/7 |
| E symboliskt tankekontrakt | 1,000 | 0,955 | 1,000 | 1,000 | 7/7 |
| E VSA-rollbindning | 1,000 | 0,955 | 1,000 | 1,000 | 7/7 |

Täckning 0,955 = korrekta avståenden på okända ord (godtas av facit).

**Per kategori (A–C, alla lika):** rollbyte 0,375 · borttappad/tillagd negation 0,81 · osedd kombination 0,79 ·
exakt 1,0. Båda baslinjernas fel på fixtures är rollbyten (`Bror hjälper Alva`, `Dag ser inte Cora`).
Negationsfixtures klaras av alla armar eftersom `inte` ändrar ordmängden; negationsfel i större mängd uppstår
när spegelsatsen finns i corpus.

**Jämförelse (grupp-bootstrap över 30 grupper, 2 000 iterationer):** E_sym − A (starkaste baslinje efter MRR):
MRR +0,182 [0,133; 0,213], träffsäkerhet +0,250 [0,182; 0,315]. 183 tankeobjekt realiserades, 0 kontrollfel.

**Tolkning:** stöder linsen *på C0*: säck-av-ord-armar (inklusive Frekvensorganets bitprofiler) kan inte skilja
"A gör B" från "B gör A", medan rollbindning kan det. B och C kalibrerades till tröskel 1,0 och blev i praktiken
detektorer för samma ordmängd. E är byggt för C0:s mönster, så resultatet visar mekanismen, inte allmän
språkförmåga. VSA-buntens kapacitet med fler roller är inte prövad.

**Oförändrat:** EVA-appen, dess data och skyddade minnen. Inga externa anrop.

**Status:** DELVIS. Paketet är byggt och DEV-kört. Låst test väntar på arbetsorder.

**Nästa säkra steg:** (1) arbetsorder för att låsa och köra testdelen; (2) lägg till motprov för synonymer,
antonymer och källa mot stark association; (3) arm D (hybrid med kalibrerad avstå-grind).
