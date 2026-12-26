# Swingworld

**Swingworld** är ett svenskt, barnvänligt golfsimulatorspel för stor golfduk där barn styr menyer och spelar tio fartfyllda 3D-minispel enbart genom att slå golfbollar — utan att ens tänka på att de tränar golf.

Spelet tar emot slag från **ProTee VX** via **ProTee Link**, utan GSPro-licens. GSPro kan fortfarande användas som reserv. Tangentbord och testläge finns via `?dev=1`.

---

## 1. Start

```bash
npm install
npm run dev        # Utvecklingsserver (öppna med ?dev=1 för tangentbord/testpanel)
npm run build      # TypeScript-kontroll + produktionsbygge till dist/
npm run preview    # Förhandsvisa produktionsbygget lokalt
npm run observe    # Passiv hårdvaruobservatör för ProTee VX / GSPro
```

---

## 2. Kontroller

### Med golfboll (simulator / golfduk)
- **Vänster slag** — väljer vänster skylt / vänster gren / styr åt vänster.
- **Höger slag** — väljer höger skylt / höger gren / styr åt höger.
- **2× rakt slag** — går tillbaka ett steg i menyträdet (eller öppnar undermeny / `Meny` i spelens tvåvalslägen). Första raka slaget ger tydlig återkoppling så inget sker av misstag.
- **Kort rulle eller fullt slag** — alla spel tar emot både korta barndrivar/rullar och hårda slag.

### Tangentbord & testläge (`?dev=1`)
- `1` — kort rulle
- `2` — slag åt vänster
- `3` — slag åt höger
- `4` — kraftfullt rakt slag (drive)
- `5` — rakt slag
- `Mellanslag` — slå testslag
- `R` — markera boll redo
- `Esc` / klick på `Tillbaka` — gå tillbaka ett steg eller till världsmenyn

### Koppla ProTee VX direkt utan GSPro (ProTee Link)
Swingworld ansluter till ProTee Labs med den officiella **ProTee Link**-bryggan. GSPro behövs inte.

1. **Starta Swingworld** (via `start-swingworld.bat` eller `npm start`).
2. **Öppna ProTee Labs** → `Settings` → `Game Options` → välj `ProTee Link` → `Connect`.
3. Launch Monitor-panelen visar `ProTee Link` som ansluten. Slå sedan som vanligt. Boll- och klubbdata kommer direkt vid slaget.

Open Connect på port `921` och E6 Connect på port `2483` finns kvar för andra launch monitors.

### Passiv ProTee VX & GSPro-integration
Swingworld lyssnar passivt på `HardwareLink` / observatören och låser varje slag så att ett fysiskt golfslag ger exakt en handling (`oneShotOneEvent`). Statuspiller nere till höger visar om `GSPro` och `ProTee VX` är anslutna. Slagdata läses från GSPro `Player.log` (`LaunchExt Vars`) så fort bollen är slagen. `currentRound.dat` används bara som reserv, eftersom den filen skrivs först när bollen har stannat.

---

## 3. Menyvägar från `Starta` till alla 10 spel

Huvudnavigeringen använder tvåvalsskyltar (`Vänster` / `Höger`) med **2× rakt slag** (eller `Tillbaka` / `Esc`) för att backa.

1. **Ponnyhagen** — `Starta` → Vänster (`Äventyr`) → Vänster (`Ponnyhagen`) · *2 slag till första spelbara handling*.
2. **Knattecupen** — `Ponnyhagen` (vid matning) → 2× rakt → Vänster (`Ponnylekar`) → Höger (`Fler ponnyspel`) → Vänster (`Knattecupen`).
3. **Runt hagen** — `Ponnyhagen` (vid matning) → 2× rakt → Vänster (`Ponnylekar`) → Höger (`Fler ponnyspel`) → Höger (`Runt hagen`).
4. **Robottåget** — `Starta` → Vänster (`Äventyr`) → Höger (`Robottåget`) · *2 slag till första spelbara handling*.
5. **Robotfältet** — `Robottåget` (vid resultat) → Höger (`Meny & fler spel`) → Vänster (`Fler robotspel`) → Vänster (`Robotfältet`).
6. **Zombietåget** — `Robottåget` (vid resultat) → Höger (`Meny & fler spel`) → Vänster (`Fler robotspel`) → Höger (`Zombietåget`).
7. **Blockkaos** — `Starta` → Höger (`Arena`) → Vänster (`Blockkaos`) · *2 slag till första spelbara handling*.
8. **Straffläggaren – fotboll** — `Starta` → Höger (`Arena`) → Höger (`Straffläggaren`) → Vänster (`Fotboll`) · *3 slag*.
9. **Straffläggaren – bandy** — `Starta` → Höger (`Arena`) → Höger (`Straffläggaren`) → Höger (`Issport`) → Vänster (`Bandy`) · *4 slag*.
10. **Straffläggaren – hockey** — `Starta` → Höger (`Arena`) → Höger (`Straffläggaren`) → Höger (`Issport`) → Höger (`Hockey`) · *4 slag*.

**Väg tillbaka med bollen:** 2× rakt slag backar ett steg i världsmenyn och tar spelaren från resultat-/valskärmar tillbaka till `Meny`. Under pågående runda kan man alltid trycka `Tillbaka` eller `Esc`.

---

## 4. Slaglängd och statistik

- **`GSPro TotalDistance` vs `Beräknat`**: När GSPro levererar uppmätt totallängd visas den märkt som simulatorvärde. I simulerat/beräknat läge (utan GSPro) beräknar Swingworlds egen 3D-fysikmotor (`src/core/ballPhysics.ts`) slaglängd, bollfart, utgångsvinkel och bollbana och märker panelen tydligt med **`Beräknat`**.
- **Robottåget ×10 & visuell ban-komprimering**: I `Robottåget`, `Robotfältet` och `Zombietåget` skalas den upplevda spellängden med **×10** (`Spelet ×10`) samtidigt som den visuella banan komprimeras så att både korta barnslag (5–25 m) och långa drivar (200–300 m) känns dramatiska på skärmen.
- **Ponnyhagen utan statistik**: Ponnyhagens matningsskärm håller skärmen helt fri från statistikrutor så fokus ligger på ponnyn, `Äpple` och `Morot`.

---

## 5. Testning

```bash
npm run build         # TypeScript-check + Vite-bygge
npm run test:physics  # Golfbollsfysik (driver, chip, putt, kort vänsterslag)
npm run test:flow     # Alla 10 spellägen, menykatalog, 11:e sport, raka slag & validering
npm run test:replay   # Inspelat slagflöde, 1 slag = 1 händelse, riktningsanalys & ProTee-parsning
```

---

## 6. Så registreras ett elfte spelläge

Ett nytt spelläge läggs till utan att skriva om `Game.ts` eller menynavigeringen:

1. **Lägg till mode-ID** i `PlayableModeId` i `src/catalog/types.ts`.
2. **Skapa spelläget** som implementerar `GameMode` (`src/modes/types.ts`) med egen `dispose()`-städning.
3. **Registrera fabriken** i `src/modes/registry.ts` (`MODE_REGISTRY`) med `theme` och eventuell `usePonyStage`.
4. **Lägg till spelet i katalogen** i `src/catalog/games.ts` (namn, grupp, `status: "active"`, `mode`) och peka ut det i rätt grupp i `src/catalog/world.ts`.
5. **Verifiera** med `npm run build && npm run test:flow` — menytesterna validerar automatiskt alla grenar och att även ett 11:e spel kan registreras rent.

---

## 7. Alla tio spellägen

| # | Spelläge | Grupp / väg | Mekanik | Status | Teststatus |
|---|---|---|---|---|---|
| 1 | **Ponnyhagen** | Äventyr → Ponnyhagen | Slå bollen i hagen, ponnyn galopperar ut och hämtar den, mata med `Äpple`/`Morot` | Aktivt | PASS |
| 2 | **Knattecupen** | Ponnyhagen → Ponnylekar → Fler ponnyspel | Hoppbana med hinder där slaget driver ponnyn över bommar och in i mål | Aktivt | PASS |
| 3 | **Runt hagen** | Ponnyhagen → Ponnylekar → Fler ponnyspel | Ridrunda runt hagen förbi bro, lada och målport | Aktivt | PASS |
| 4 | **Robottåget** | Äventyr → Robottåget | 5 utslag med `Eld ×10`/`Is ×10`/krafteffekter genom ändlös robotsvärm | Aktivt | PASS |
| 5 | **Robotfältet** | Robottåget → Fler robotspel | Träffa energikärnan och rensa robotsvärmen i 5 slag med täckningspoäng | Aktivt | PASS |
| 6 | **Zombietåget** | Robottåget → Fler robotspel | Diskozombies med partyhattar, strålkastare, danspoäng och konfetti | Aktivt | PASS |
| 7 | **Blockkaos** | Arena → Blockkaos | Uppdrag: riv huset under pilen. Livmätaren töms för varje träff, sedan rasar hela huset och ger 1–3 stjärnor efter antal bollar (sparas per hus). Träd i vägen tas bort. Guld ur husen ger en kraftboll (bomb, jätte, trippel) som stannar kvar tills den träffar. Åtta olika utmaningar i varje värld (hus, ballonger, ringar, prick, guldvagn, domino, långt slag) och sist världens boss; boken ”Alla utmaningar” hoppar direkt till vilken som helst (`src/modes/arena/blocks/challenges.ts`) | Aktivt | PASS |
| 8 | **Straffläggaren – fotboll** | Arena → Straffläggaren → Fotboll | Straffar utan maxgräns (mjuk avstämning var 10:e: Vänster = fortsätt, Höger / 2×rakt = meny). Väldigt förlåtande: alla bra slag går in, övriga ~50 % (deterministiskt varannan). Straffarna spelas som **Fotbollscupen**: kvartsfinal, semifinal och final, var och en en straffläggning om fem straffar mot ett lag som skjuter en straff efter varje straff spelaren skjuter (den går in med 38, 52 och 64 % sannolikhet i de tre omgångarna, 0,62 gånger så ofta i Barn-läget). Flest mål efter fem vinner, står det lika fortsätter det med en straff var, och en match är slut så fort den är avgjord. Vinst ger nästa omgång och 3 mynt, vunnen final 10 mynt; efter en förlust eller en vunnen cup börjar nästa straff en ny cup. Omgång, lag, ställning och en lampa per straff står på resultattavlan över läktaren (`src/modes/arena/footballCup.ts`, `cupScoreboard.ts`) | Aktivt | PASS |
| 9 | **Straffläggaren – bandy** | Arena → Straffläggaren → Issport → Bandy | Iskall bandyplan med bollglid över isen mot stor bandymålbur | Aktivt | PASS |
| 10 | **Straffläggaren – hockey** | Arena → Straffläggaren → Issport → Hockey | Ishockeyrink med sargstuds och skott mot hockeymålvakt | Aktivt | PASS |

---

## 8. Verkliga före- och efterbilder (UX-varv 01–04)

- **UX-varv 1 (*Kan ett barn förstå nästa slag?*)** — [Anteckningar](design/implementation/ux/01/notes.md)
  - Första raka slaget: [före](design/implementation/ux/01/02b-before-straight1-feedback.png) → [efter](design/implementation/ux/01/02b-after-straight1-feedback.png)
  - Blockkaos utslagsmatta & redo-ring: [före](design/implementation/ux/01/04-before-blockkaos-ready.png) → [efter](design/implementation/ux/01/04-after-blockkaos-ready.png)
  - Fotboll redo-vy: [före](design/implementation/ux/01/06-before-fotboll-ready.png) → [efter](design/implementation/ux/01/06-after-fotboll-ready.png)
  - Ponnylekar tvåvalsskyltar: [före](design/implementation/ux/01/10-before-ponnylekar-choice.png) → [efter](design/implementation/ux/01/10-after-ponnylekar-choice.png)
  - Robottåget resultatskärm: [före](design/implementation/ux/01/16-before-robottaget-results.png) → [efter](design/implementation/ux/01/16-after-robottaget-results.png)
- **UX-varv 2 (*Känns det som mitt golfslag?*)** — [Anteckningar](design/implementation/ux/02/notes.md)
  - Blockkaos bollbana & träff: [före](design/implementation/ux/02/01-before-blockkaos-midflight.png) → [efter](design/implementation/ux/02/01-after-blockkaos-midflight.png) · [träff efter](design/implementation/ux/02/02-after-blockkaos-impact.png)
  - Fotboll skottbana: [före](design/implementation/ux/02/03-before-fotboll-midflight.png) → [efter](design/implementation/ux/02/03-after-fotboll-midflight.png)
  - Bandy isglid & mål: [före](design/implementation/ux/02/05-before-bandy-glide.png) → [efter](design/implementation/ux/02/05-after-bandy-glide.png) · [mål efter](design/implementation/ux/02/06-after-bandy-goal.png)
  - Robottåget eldflykt: [före](design/implementation/ux/02/09-before-robottaget-fire-flight.png) → [efter](design/implementation/ux/02/09-after-robottaget-fire-flight.png)
  - Knattecupen hopp: [före](design/implementation/ux/02/10-before-knattecupen-midjump.png) → [efter](design/implementation/ux/02/10-after-knattecupen-midjump.png)
- **UX-varv 3 (*Ser det bra ut på golfduken?*)** — [Anteckningar](design/implementation/ux/03/notes.md)
  - Världskarta 16:9 & 4:3: [före 1080p](design/implementation/ux/03/01-before-varldskarta-1920x1080.png) → [efter 1080p](design/implementation/ux/03/01-after-varldskarta-1920x1080.png) · [före 4:3](design/implementation/ux/03/01-before-varldskarta-1440x1080.png) → [efter 4:3](design/implementation/ux/03/01-after-varldskarta-1440x1080.png)
  - Arena 16:10 & 4:3: [före 1920×1200](design/implementation/ux/03/03-before-arena-1920x1200.png) → [efter 1920×1200](design/implementation/ux/03/03-after-arena-1920x1200.png) · [efter 4:3](design/implementation/ux/03/03-after-arena-1440x1080.png)
  - Matningen i Ponnyhagen: [före 1080p](design/implementation/ux/03/04-before-matning-1920x1080.png) → [efter 1080p](design/implementation/ux/03/04-after-matning-1920x1080.png)
  - Största explosionen (Robottåget): [före 1080p](design/implementation/ux/03/05-before-explosion-1920x1080.png) → [efter 1080p](design/implementation/ux/03/05-after-explosion-1920x1080.png)
  - Blockraset (Blockkaos): [före 1080p](design/implementation/ux/03/06-before-blockras-1920x1080.png) → [efter 1080p](design/implementation/ux/03/06-after-blockras-1920x1080.png)
  - Målvaktsräddningen (Fotboll): [före 1080p](design/implementation/ux/03/07-before-raddning-1920x1080.png) → [efter 1080p](design/implementation/ux/03/07-after-raddning-1920x1080.png)
- **UX-varv 4 (*Vill man spela en gång till?*)** — [Anteckningar](design/implementation/ux/04/notes.md)
  - 1080p-bevisbilder: [Robottåget](design/implementation/ux/04/01-after-1080p-robottaget-explosion.png), [Blockkaos](design/implementation/ux/04/02-after-1080p-blockkaos-collapse.png), [Ponnyhagen](design/implementation/ux/04/03-after-1080p-ponnyhagen-gallop.png), [Robotfältet](design/implementation/ux/04/04-after-1080p-robotfaltet-swarm.png), [Zombietåget](design/implementation/ux/04/05-after-1080p-zombietaget-confetti.png)

---

## 9. Fyra korta UX-slutsatser

1. **UX-varv 1 (*Förstå nästa slag*)**: Tydliga vänster/höger-ikoner på tvåvalsskyltar, en lysande redo-ring med utslagsmatta kring bollen och begriplig återkoppling redan på första raka slaget tog bort tvekan i både menyer och spellägen.
2. **UX-varv 2 (*Känslan av mitt golfslag*)**: Ett lysande 3D-bollspår, live-synkad poäng/träffmarkering i HUD:en och tydligare bollkontrast gjorde att varje enskilt slag omedelbart känns fysiskt och personligt.
3. **UX-varv 3 (*Golfduken i 16:9, 16:10 och 4:3*)**: Sömlös himmel-till-äng-inramning, vertikalt centrerad skylttypografi, borttagen överlappning mellan `Tillbaka` och `Äpple` samt ordentligt ljussatta 3D-arenor med skuggor och publik gav en helgjuten storbildskänsla.
4. **UX-varv 4 (*Spela en gång till*)**: Kortare övergångar (`460 ms` meny, `180 ms` val), tystad omstart utan dubbelljud och frigjorda WebGL-texturer/skuggkartor gjorde spelet rappt, stabilt i 60 fps och redo för många rundor i sträck.

---

## 10. Testresultat & vad som återstår

### Automatiska tester (PASS)
- `npm run build` — **PASS** (0 TypeScript-fel, produktionsbygge klart)
- `npm run test:physics` — **PASS** (`Golfbollsfysik OK`: driver 240,6 m, chip 25,8 m, putt 6,4 m, kort vänsterslag 3,9°)
- `npm run test:flow` — **PASS** (alla 10 spellägen, världsmeny, 11:e sport, raka slag, hårdvaruflöde & validering)
- `npm run test:replay` — **PASS** (`oneShotOneEvent: true`, riktning vänster/höger/rakt/siktat & ProTee-parsning OK)

### Egen visuell granskning & 1080p-prestandamätning (simulerad genomgång i Chrome)
- **Testmiljö**: Apple M4 Pro, 24 GB RAM, macOS 26.5, Google Chrome 159.0.8154.110, `ANGLE Metal Renderer: Apple M4 Pro`, 1920×1080 (`deviceScaleFactor: 1`).
- **Stresstest**: Alla 10 lägen omspelade ≥2 gånger (`10/10 PASS`), långsam spelare (`PASS`), 6 snabba slag i följd (`PASS`), avbruten runda med `Esc` (`PASS`), 20 snabba världsbyten (`0 JS-fel`, geometrier stabilt 29, texturer kraftigt reducerade efter städning).
- **1080p-bildtider** (143 bildrutor per sekvens, mål ≤16,7 ms / 60 fps):
  - Robottåget explosion: **median 16,70 ms / p95 16,70 ms**
  - Blockkaos blockras: **median 16,70 ms / p95 16,70 ms**
  - Ponnyhagen galopp: **median 16,70 ms / p95 16,70 ms**
  - Robotfältet svärmträff: **median 16,70 ms / p95 16,70 ms**
  - Zombietåget konfetti: **median 16,70 ms / p95 16,80 ms**

### Faktiska användartester med barn
- **Ej genomförda ännu.** All UX-granskning ovan är vår egen visuella och simulerade genomgång i webbläsare; nästa steg är att låta riktiga barn slå bollar i simulatorn och observera var de skrattar, tvekar eller vill slå igen.

### Liveprov med ProTee VX / GSPro på stor golfduk
- **Återstår med riktig hårdvara och projektor:**
  - Provköra `npm run observe` mot riktig ProTee VX och aktiv GSPro-session (bekräfta verklig fördröjning, boll-redo-cykel och att `GSPro TotalDistance` ersätter `Beräknat`).
  - Kontrollera ljusstyrka, kontrast, projektormarginaler och läsbarhet på den faktiska golfduken i golflokalens belysning.
  - Kontrollmäta 1080p-bildtider på simulator-PC:n om den har svagare GPU än testdatorn (Apple M4 Pro).

---

## 11. Sparade spelare, mynt och klistermärken

Varje spelare sparas under namnet i sin plats i Rundinställningar (en plats utan namn sparas som `Spelare N`). Sparat per spelare: mynt, nivå, klistermärken, träffar per värld (samlingarna), antal slag per spel och hur hårt spelaren brukar svinga. Allt ligger i webbläsarens `localStorage` (`swingworld.players`); rensas webbläsarens data försvinner det.

- **Svingen mäts av sig själv.** De tre första uppmätta slagen sätter spelarens referensfart, och den följer sedan spelarens senaste fulla slag. Lätta slag med flit räknas inte, sex lätta slag i rad gör det (då var referensen någon annans).
- **Barn-läget spelar efter spelarens egen måttstock.** En uppmätt spelares vanliga slag går lika långt som det hårdaste slagarens vid skärmen (minst 50 m/s). En femåring som slår 12 m/s bredvid en vuxen på 61 m/s spelas i 61 m/s. Ett pet förblir ett pet, och Vuxen-läget spelar alltid exakt det som mättes.
- **Mynt:** 1 per slag, 2 till för en träff (spelets poäng steg), 5 per klistermärke, och i golf 3–9 för ett färdigspelat hål. Mynten ger nivåer (Nybörjare → Swingworld-legend).
- **Kortet** med namn, nivå och mynt visas några sekunder efter varje slag. Klick på kortet öppnar klistermärkesboken; ett slag eller ett klick stänger den.
- **Samlingar:** varje träff i ett spel är ett steg mot nästa fynd i spelets värld. Hästar till **Stallet** (ponnyspelen och Hästgården), räddade robotar till **Verkstaden** (robotspelen, Boss-läget och Rymdhopp), hus till **Byn** (Blockkaos och blockbanorna), pokaler till **Pokalskåpet** (sporterna), djur till **Safariboken** (Dino-Safari, Andjakten, Jätteträdgården, Magiska Äventyrsgolfen och Piratön) och plantor till **Trädgårdslandet** (zombie- och trädgårdsspelen). Åtta fynd per värld: första träffen ger det första, och varje nästa fynd kräver en träff mer än det förra (1, 3, 6, 10, 15, 21, 28 och 36 träffar). Kortet visar hur långt det är till nästa, ett nytt fynd får en banderoll med sin bild, och boken visar allt som finns att hitta (det som inte är hittat som en skugga). Ett fynd ger inga mynt. **Fynden syns i spelen**, för den vid skärmen som har hittat flest: de hittade hästarna går i **Ponnyhagen** bland ponnyerna (hagen har tio hästar; varje hittad häst tar en plats, och en som hittas under spelets gång kommer in längst bort och går till sin plats), husen står som en bygata på väg mot porten i **Blockkaos** öppna värld (utan dynamit, och ett nytt hus byggs på en gång), och de räddade robotarna svävar i en båge på var sida om utslagsplatsen i **Robotfältet** (i luckan mellan bollen och svärmen, vända mot spelaren). I Ponnyhagen, som inte har någon poäng, räknas en matad ponny som träffen. Där ett spel inte har något bättre sätt står världens fynd på en **tavla** (namn, antal och de åtta fynden, de ohittade som skuggor; ett nytt fynd ritas direkt): Pokalskåpet i Fotboll, Hockey, Bandy, Bowling och Bullseye, Trädgårdslandet i Zombiefältet och Trädgårdsförsvar 3D, och världens tavla vid sidan av fairway på varje golfbana som hör till en värld (Safariboken på djurbanorna, Stallet på Hästgården, Verkstaden på Robotfabriken, Byn på blockbanorna, Trädgårdslandet på Zombieträdgården). På golfbanorna står tavlan en bit framför den utslagsplats som ligger närmast green (barnens framflyttade tee när någon spelar från den) och bara i de tecknade stilarna: Realistiskt har inga skyltar på banan (`src/modes/shared/findBoard.ts`). Några spel (Dart, Duck Hunt, Trädgårdskriget, Hyper Rail och Robottåget) har ingen tavla: där syns samlingen på kortet efter slaget och i banderollerna. Spel utanför världarna (de riktiga golfbanorna, Driving Range, Godislandet, Lost Temple, Dust 2) ger mynt men inga fynd. Världarna, spelen och fynden står i `src/core/collection.ts`, bilderna ritas i `src/ui/collectionArt.ts`.
- Idén med referensfart kommer från Sim Clash (MIT), `lib/kid-assist.js`.

Test: `npm run test:players`.

## 12. Berättarröst

**En riktigt bra röst eller ingen röst alls.** Rösten reagerar på träffar, nya klistermärken, nya nivåer och spelarbyten (`src/core/voiceLines.ts`, svenska och engelska, flera tagningar per replik). Spelet spelar bara inspelade klipp ur `public/voice/`. Finns inga klipp för språket är spelet tyst: webbläsarens syntetiska röst används aldrig, varken av berättaren eller av golfrundans kommentator (som bara visar text). Just nu finns inga klipp, så spelet har ingen röst. Stäng av med ljudknappen eller `localStorage["swingworld.narrator"] = "off"`.

```bash
npm run voice                 # spelar in alla repliker och skriver manifestet
npm run voice -- --dry-run    # visar vad som skulle spelas in (och vad klippen ska heta)
npm run voice -- --check      # kontrollerar manifestet mot replikkatalogen
```

Tre vägar till klipp som är värda att höra:

- **ElevenLabs:** sätt `ELEVENLABS_API_KEY` och `ELEVENLABS_VOICE_ID` och kör `npm run voice` (skrivet efter dokumentationen, ännu inte kört mot tjänsten).
- **En människa:** spela in replikerna och lägg filerna i `public/voice/sv/` och `public/voice/en/` med namnen som `--dry-run` visar (m4a, mp3, ogg eller wav). `npm run voice` skriver sedan manifestet.
- **Macens stora röster:** `say` används bara med en röst av typen Premium eller Enhanced (till exempel "Alva (Premium)", installeras under Systeminställningar > Hjälpmedel > Uppläst innehåll > Systemröst > Hantera röster). De små rösterna som följer med varje Mac låter som en maskin och används inte om de inte anges med `--voice`.

Ett språk kommer med i manifestet först när varje tagning av varje replik har ett klipp.

## 13. Banlistan och Rundinställningar med bollen

Listor går inte att välja i genom att sikta. Där flyttar slagen en markör (guldring):

- **Slag åt vänster** — nästa bana, och efter den sista `Tillbaka`.
- **Slag åt höger** — väljer. I banlistan öppnas Rundinställningar med markören på `Spela`, så ett slag till åt höger startar rundan.
- I Rundinställningar går markören genom alla reglage. En lista stegar till nästa värde, och ett namnfält stegar mellan färdiga namn (Räven, Ugglan …) så att ett barn utan tangentbord får en egen sparad spelare.
- Ett rakt slag gör inget; ledtexten säger vad man ska göra.

## 14. Att testa på simulatorn: ProTee VX och ProTee Link

1. Starta Swingworld utan GSPro.
2. I ProTee Labs: `Game Options` → `ProTee Link` → `Connect`.
3. Panelen ska visa ProTee Link som ansluten, och ett riktigt slag ska registreras direkt.
4. Reserven är oförändrad: med GSPro igång och ProTee Link frånkopplad läses slagen ur `Player.log`.

Servern svarar numera med `DistanceToTarget` i varje svar, skickar spelarmeddelandet (201) en gång per anslutning, skriver ett svar per paket med minst 75 ms emellan, och spelar inte ett slag två gånger när det skickas om på en ny anslutning.

## 15. Träd, specialbollar och tangenter i golfen

- **Träd stoppar bollen** i utseendet Realistiskt. Stammen är solid och bollen studsar mot barken. Kronan släpper igenom bollen med en viss chans: för varje meter inne i lövverket kan den möta en gren och falla ner. Träden har samma höjd och kronbredd som de ritas med (ek, lönn, björk, gran). Samma slag slutar alltid på samma ställe. En spelare på familjeregler (hjälpnivå 3–5) flyger igenom träden. De tecknade utseendena och blockvärlden har inga trädkollisioner än.
- **Specialbollar** vinns med varje nytt klistermärke och varje ny nivå, i tur och ordning: Raket, Fjäder, Laser, Stenstuds, Magnet, Spöke, Klister, Guld. En väska rymmer fem. Bollen spelas av sig själv på spelarens nästa fulla slag i en golfrunda (inte på eller vid green, inte närmare flaggan än 60 m).
- **Tangenter i en golfrunda:** `M` tar om senaste slaget (mulligan), `C` visar scorekortet, `O` flyger över hålet, `G` visar eller döljer rutnätet på green.
- **Puttläget** slås på av sig självt när bollen ligger på green eller greenkant. Kameran går ner bakom bollen, närmare för en kort putt och längre bak för en lång. Över greenen ligger ett rutnät med en linje per meter. Linjerna har lutningens färg (blek på plan mark, sedan gul, orange och röd där bollen knappt blir liggande), och längs linjerna rinner kulor nedför, fortare ju brantare det är. Rutan bredvid klubban visar puttens längd, hur många centimeter den går uppför eller nedför och vilken längd den spelas som på plan green. Hjälpnivå 2 och uppåt får också veta var man siktar (centimeter vänster eller höger om hålet), och på familjeregler (hjälpnivå 3–5) ritas puttens linje på greenen och siktet ställs in efter den. Pilarna flyttar siktet en halv grad i taget på green. En putt rullar med den fart den slogs med (alla andra slag har en lägsta fart på 5,5 m/s). På familjeregler får putten minst den fart som når hålet. Kameran Hög behåller sin vy uppifrån.
- Trädmodellen och specialbollarna följer Sim Clash (MIT), `lib/tree-obstacles.js` och `docs/arcade.md`.

Test: `npm run test:players` (sparade spelare, röst, specialbollar, träd) och `node server/puttingTest.mjs` (greenens uppmätning och puttläsningen mot spelets egen rullfysik; ingår i `npm run test:physics`).

## 16. Grafik: Default eller HQ (Unreal)

På Höstparken, Klippkusten och Gamla Heden väljer du **Grafik** i Rundinställningar: `Default` (three.js) eller `HQ`, där banan ritas av ett Unreal-program på samma dator. Spelet, bollen och poängen är desamma. Saknas HQ, eller stängs det, ritar Default.

HQ installeras med `npm run hq:setup` när Unreal Engine 5.9 finns på datorn. Mer i [unreal/README.md](unreal/README.md). Test: `npm run test:hq`.

## 17. Trädgårdsförsvar 3D: 99 nivåer utan avbrott

Spelet rullar hela tiden: ingen fråga, ingen paus. Nya zombier klättrar upp ur gräset när det börjar glesna. Efter 40 zombier kommer nivåns boss (tre träffar, och varje boll tar), sedan sveper nästa nivå förbi medan nästa boll redan kan slås. En nivå är ungefär 20 slag.

- Varje nivå har eget väder och ljus, egna hattar och en egen boss; ingen kombination kommer två gånger. Var tionde nivå slutar med en bossvåg på tre, och nivå 99 med Zombiekejsaren.
- Efter nivå 99: fyrverkeri, alla figurer på gräsmattan och eftertexter, tills någon slår en boll. Då börjar nivå 1 om.
- Nivån sparas i webbläsaren (`swingworld.garden3d`), så familjen fortsätter där den slutade. **Börja om** går till nivå 1.
- Titta på en viss nivå: `?mode=garden-3d&level=99`.
- Nivåplanen står i `src/modes/train/garden/levels.ts`, figurerna i `cast.ts`, himmel, väder och fyrverkeri i `sky.ts`.

Test: `npm run test:garden` (spelar hela vägen från nivå 1 till 99 och omstarten).

Zombierna är skulpterade i kod (`garden/zombie.ts`): tre olika, plus en jätte som bossarna är byggda av. `modes/shared/sculpt.ts` gör formen till ett skal med smuts, mossa och skuggor inbakade. Samma zombier går i Trädgårdsäventyret, i Zombiefältet, på golfbanan och i Trädgårdskriget.

## 18. Trädgårdsäventyret

Ett eget kort bredvid Trädgårdsförsvar 3D, som är kvar precis som det var. Någon har tagit den stora väckarklockan, och alla zombier går i sömnen. Man reser 1,5 km genom åtta länder (Trädgården, Pumpafälten, Kvarnbäcken, Svampskogen, Snöberget, Långa stranden, Mullvadsgruvan, Drömslottet) för att hämta den.

- **Varje slag klarar sitt uppdrag.** Går bollen fel smäller det där den landar, och en löpeld springer därifrån till rätt ställe. 88 slag är hela resan.
- **Efter varje slag går det framåt av sig självt:** till fots, i långa skutt genom svampskogen, på kälke, i luftballong eller i gruvvagn. Inget stannar och inget frågar.
- **Uppdragen:** skjutsa hem zombier, rädda vänner ur burar (de följer med), spräng murar av sten, stockar, is eller lådor, välta vakttorn, tänd fyrverkerier, spräng vattentorn, fäll ner broar, och en boss med tre hjärtan i varje land. Sist ringer man i klockan, och nästa boll börjar en ny resa.
- **Zombierna samlas på olika sätt** (klunga, bowlingkäglor, mänsklig pyramid, långdans, ringdans), murarna är byggda av det som finns i landet, och igelkotten i ryggsäcken pratar på utan att något stannar.
- **Andra och tredje resan** går i solnedgång och månljus, med nya färger på zombiernas kläder.
- **Platsen sparas efter varje slag.** *Börja om* går till trädgårdens grind. `?mode=garden-adventure&land=5` hoppar till ett land.
- **Landskapet** använder samma skannade träd, palmer, mark och himlar som de realistiska golfbanorna (`public/assets/realistic`), plus egna gräs, blommor, stenar, murar, torn och slott. Höst, snö, strand och norrsken görs med färg och ljus. Vägen räknas i `road.ts`, naturen i `nature.ts`, ljuset och byggnaderna i `land.ts`.
- **Första starten** är mörk en kort stund tills skogen och himlen är hämtade; spelet går under tiden.
- Berättelsen, länderna och ordningen står i `src/modes/train/journey/story.ts`; `npm run test:garden` spelar igenom hela resan.

## Publicera utan historik

Gamla namn och bilder finns kvar i git-historiken. `sh scripts/clean-export.sh ../swingworld-public` gör en ren kopia i ett nytt förråd med en enda commit; det är den som ska läggas ut. Källor och licenser står i `public/ATTRIBUTION.md`.

## 19. Kristallfronten: Överlevnad och Expedition

Två sätt att spela, valda med flikarna överst. Valet minns webbläsaren.

- **Överlevnad.** Rovern står still bakom fem bunkrar och krabborna kommer, våg efter våg. Varje boll sprängs, och gnistorna hoppar vidare till de närmaste flockarna, så inget slag är bortkastat. En våg är över när bollarna har skingrat nog många (ungefär 7–20 slag), aldrig av sig själv. Då landar en förstärkning: utforskare, en extra rover, en kupol eller ett stjärnfall. Var femte våg kommer Krabbdrottningen.
- **Man kan inte förlora.** En bunker som ger vika byggs upp igen efter nio sekunder. Kommer någon ända fram kastar roverns stjärnring tillbaka dem. Inga frågor, inga pauser, inget slut; dagen går över i kväll och natt under tiden. Längsta vågen sparas som rekord (`swingworld.crystal-front`).
- **Expedition** är det som fanns förut: rulla fram, töm bona och ta kratern. Övningsfältet har gått upp i Överlevnad (avståndsskyltarna är kvar).
- Vågorna styrs i `src/modes/scifi/crystalFront/siege.ts`.

Test: `node server/crystalFrontTest.mjs`.

## 20. Trädgårdskriget: tre stigar och ett steg per slag

Omgjort från grunden. Förut gick zombierna framåt hela tiden och man behövde träffa rätt ruta av fyrtio; nu väntar världen på spelaren.

- **Vänster, rakt eller höger.** Starten på slaget väljer stig (gränsen går vid 3,5 grader). Längden avgör hur långt bort det smäller, men bollen dras till närmaste zombie, så varje slag träffar.
- **Ett steg per slag.** Ingen rör sig mellan slagen. Stigen som är mest värd lyser i kanterna.
- **Man kan inte förlora.** Den som når muren skjuts iväg av kristallen ovanför. Är kristallen nyss använd får de knacka på muren så länge.
- **Hjälp på stigen:** bomben rensar hela stigen, frosten håller alla stilla i fyra slag. Efter 26–48 zombier kommer nivåns boss (tre eller fyra träffar, varje boll tar). En nivå är 12–25 slag, och nästa har nytt väder och ljus.
- Nivån sparas (`swingworld.tradgardskriget`); **Börja om** går till nivå 1.
- Reglerna står i `src/modes/train/gardenWar.ts`, bilden i `GardenWarMode.ts`.

Test: `node server/gardenWarTest.mjs` (ingår i `npm run test:garden`).
