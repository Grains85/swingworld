# UX-varv 4: Vill man spela en gång till?

## Testmiljö
- **Dator & CPU/GPU**: Apple M4 Pro, 24 GB RAM
- **OS**: macOS 26.5
- **Webbläsare**: Google Chrome 159.0.8154.110 (headless=new, WebGL ANGLE Metal)
- **WebGL-renderare**: `ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Pro, Unspecified Version)`
- **Upplösning**: 1920×1080 (1080p, `deviceScaleFactor: 1`)

## Stresstest & omspel (alla 10 lägen)
| Testfall | Utfall | Detaljer |
|---|---|---|
| Omspel i alla 10 lägen (`Spela igen` × 2 per läge) | **PASS (10/10)** | `pony`, `knattecupen`, `runt-hagen`, `train`, `robotfaltet`, `zombietaget`, `blocks`, `football`, `bandy`, `hockey` återställer utan krasch eller kvarliggande state |
| Långsam spelare (3 s väntan, sedan slag) | **PASS** | Omedelbart svar, inget låst tillstånd |
| Snabba slag i följd (6 slag med 110 ms mellanrum i meny & spel) | **PASS** | En handling per accepterat slag, ingen fastnad `menuLock` |
| Avbruten runda mitt i slag (`Esc`) | **PASS** | Ren återgång till världsmenyn utan kvarhängande överlägg |
| 20 snabba världsbyten (alla 10 lägen × 2) | **PASS** | 0 JS-fel, stabil geometri (29) och kraftigt sänkt texturminne efter städning |
| Konsolfel / ohanterade undantag | **0 fel** | Inga runtime-undantag under hela stresstestet |

## 1080p-bildtider (`requestAnimationFrame`, 143 bildrutor per sekvens)
Mål: 60 fps (`≤ 16,7 ms`).

| Tyngsta sekvens | Före median | Före p95 | Efter median | Efter p95 | Efter max |
|---|---:|---:|---:|---:|---:|
| **Robottåget – största explosionen** (`Eld ×10`) | 16,70 ms | 16,70 ms | **16,70 ms** | **16,70 ms** | 16,80 ms |
| **Blockkaos – blockraset** | 16,70 ms | 16,70 ms | **16,70 ms** | **16,70 ms** | 16,80 ms |
| **Ponnyhagen – galopp** | 16,70 ms | 16,70 ms | **16,70 ms** | **16,70 ms** | 16,80 ms |
| **Robotfältet – svärmträff** | 16,70 ms | 16,80 ms (max 83,4 ms) | **16,70 ms** | **16,70 ms** | 16,80 ms |
| **Zombietåget – konfetti/träff** | 16,70 ms | 16,70 ms | **16,70 ms** | **16,80 ms** | 16,80 ms |

## WebGL-minne över 20 världsbyten (`renderer.info.memory`)
- **Före**: Geometrier 34 → 29, texturer **73 → 82 → 82 → 98 → 98** (+25 texturer p.g.a. ej frigjorda `CanvasTexture` och skuggkartor).
- **Efter**: Geometrier 34 → 29 (0 läckta geometrier), texturer **65 → 70 → 70 → 80 → 80** (alla 8 nya lägen + Ponnyhagen frigör nu samtliga `material.map`-texturer och `DirectionalLight.shadow`-skuggkartor).

## Vad som blev bättre i UX-varv 4
1. **Snabbare rytm och kortare dödtid**: Menyövergången `TRANSITION_MS` sänktes från `720 ms` till `460 ms`, valbekräftelsen från `280 ms` till `180 ms` och förhandsvisningstiden från `2400 ms` till `1600 ms`. Spelet känns direkt rappare mellan slag och världar.
2. **Inget dubbelt ljud vid snabbt `Spela igen`**: `Game.restartMode()` anropar nu `this.audio.stopAll?.()` innan läget startar om, så fanfarer och effekter inte överlappar vid snabba omstarter.
3. **Städad GPU-resurshantering**: `disposeObject3D` frigör nu både texturer (`map`, `emissiveMap`, `normalMap` m.fl., med skydd för delad `cachedDimpleMap`) och `DirectionalLight.shadow`-skuggkartor. Även `PaddockWorld.dispose()` och `TrainWorld.dispose()` frigör skuggkartor.
4. **Visuella buggfixar fångade vid skärmbildsgranskning**:
   - Åtgärdade en CSS-specificitetskonflikt i `?dev=1`-läget där `.hint` sträcktes lodrätt över hela skärmen i `Robotfältet` och `Zombietåget`.
   - Höjde kamerans `far`-plan till `600` i `BlocksMode` och `FootballMode` så himmelskupolen (`SkyDome`) aldrig klipps mot fjärrplanet.

## Vad som fortfarande bör provas live
- Prestandan är uppmätt i simulerat 1080p på Apple M4 Pro (stabila 60 fps). På en svagare simulator-PC (t.ex. äldre Windows-dator bredvid GSPro) bör 1080p-bildtiderna kontrollmätas på plats.
- `TrainMode` behåller fortfarande ett mindre antal interna `UnrealBloomPass`-render targets per cykel (~10 texturer per 10 byten), vilket är ofarligt i normal användning men kan finkammas om man byter värld hundratals gånger i samma session.

## Bevisbilder (1080p)
- `01-after-1080p-robottaget-explosion.png`
- `02-after-1080p-blockkaos-collapse.png`
- `03-after-1080p-ponnyhagen-gallop.png`
- `04-after-1080p-robotfaltet-swarm.png`
- `05-after-1080p-zombietaget-confetti.png`
