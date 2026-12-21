# Swingworld — Genomförandestatus

Alla 10 spellägen, samtliga 4 UX-varv och alla automatiska testsviter är klara och verifierade.

## Spellägen (10/10 aktiva)
| # | Spelläge | ModeId | Grupp / väg | Status | Automatiska tester |
|---|---|---|---|---|---|
| 1 | **Ponnyhagen** | `pony` | Äventyr → Ponnyhagen | Klar | PASS |
| 2 | **Knattecupen** | `knattecupen` | Ponnyhagen → 2×rakt → Ponnylekar → Fler ponnyspel → Knattecupen | Klar | PASS |
| 3 | **Runt hagen** | `runt-hagen` | Ponnyhagen → 2×rakt → Ponnylekar → Fler ponnyspel → Runt hagen | Klar | PASS |
| 4 | **Robottåget** | `train` | Äventyr → Robottåget | Klar | PASS |
| 5 | **Robotfältet** | `robotfaltet` | Robottåget → Resultat → Meny & fler spel → Fler robotspel → Robotfältet | Klar | PASS |
| 6 | **Zombietåget** | `zombietaget` | Robottåget → Resultat → Meny & fler spel → Fler robotspel → Zombietåget | Klar | PASS |
| 7 | **Blockkaos** | `blocks` | Arena → Blockkaos | Klar | PASS |
| 8 | **Straffläggaren – fotboll** | `football` | Arena → Straffläggaren → Fotboll | Klar | PASS |
| 9 | **Straffläggaren – bandy** | `bandy` | Arena → Straffläggaren → Issport → Bandy | Klar | PASS |
| 10 | **Straffläggaren – hockey** | `hockey` | Arena → Straffläggaren → Issport → Hockey | Klar | PASS |

## UX-varv (4/4 klara)
- [x] **UX-varv 1** — *Kan ett barn förstå nästa slag?* (`design/implementation/ux/01/notes.md`, före-/efterbilder verifierade)
- [x] **UX-varv 2** — *Känns det som mitt golfslag?* (`design/implementation/ux/02/notes.md`, före-/efterbilder verifierade)
- [x] **UX-varv 3** — *Ser det bra ut på golfduken?* (`design/implementation/ux/03/notes.md`, 17 före- och 17 efterbilder i 1920×1080, 1920×1200 och 1440×1080 verifierade)
- [x] **UX-varv 4** — *Vill man spela en gång till?* (`design/implementation/ux/04/notes.md`, 10/10 omspel × 2, 1080p median 16,70 ms / p95 16,70–16,80 ms på Apple M4 Pro, 0 JS-fel, WebGL-minne städat)

## Slutverifiering
- [x] `npm run build` — PASS
- [x] `npm run test:physics` — PASS
- [x] `npm run test:flow` — PASS
- [x] `npm run test:replay` — PASS
- [x] `README.md` uppdaterad
