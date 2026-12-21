# UX-iteration 1 – "Kan ett barn förstå nästa slag?"

> **Metod:** Simulerad genomgång i den riktiga körbara appen (\`dist/\` via lokal HTTP-server + Google Chrome headless 1920×1080 med deterministiska bollslag via tangentbordets testslag \`1\`–\`5\` / \`R\`). Inga riktiga barn eller ProTee VX-slag har testats ännu.

## Exakt antal golfslag från \`Starta\` till första spelbara handling

| # | Spelläge | Menyväg med enbart bollslag | Antal slag från \`Starta\` |
|---|---|---|---|
| 1 | **Ponnyhagen** | Vänster (Äventyr) → Vänster (Ponnyhagen) | **2 slag** |
| 2 | **Robottåget** | Vänster (Äventyr) → Höger (Robottåget) | **2 slag** |
| 3 | **Blockkaos** | Höger (Arena) → Vänster (Blockkaos) | **2 slag** |
| 4 | **Fotboll** | Höger (Arena) → Höger (Straffläggaren) → Vänster (Fotboll) | **3 slag** |
| 5 | **Bandy** | Höger (Arena) → Höger (Straffläggaren) → Höger (Issport) → Vänster (Bandy) | **4 slag** |
| 6 | **Hockey** | Höger (Arena) → Höger (Straffläggaren) → Höger (Issport) → Höger (Hockey) | **4 slag** |
| 7 | **Knattecupen** | Äventyr → Ponnyhagen → 1 bollrull till matning → 2 raka (Ponnylekar) → Vänster (Byt ponny / Fler ponnyspel) → Höger (Fler ponnyspel) → Vänster (Knattecupen) → Vänster/Höger (Hopprunda / Fri hoppning) | **9 slag** (7 från Ponnyhagens matning) |
| 8 | **Runt hagen** | Samma väg som Knattecupen t.o.m. Fler ponnyspel → Höger (Runt hagen) | **8 slag** (6 från Ponnyhagens matning) |
| 9 | **Robotfältet** | Äventyr → Robottåget → 5 slag (runda klar) → Höger (Meny & fler spel) → Vänster (Fler robotspel) → Vänster (Robotfältet) | **10 slag** (3 från Robottågets resultat) |
| 10 | **Zombietåget** | Äventyr → Robottåget → 5 slag (runda klar) → Höger (Meny & fler spel) → Vänster (Fler robotspel) → Höger (Zombietåget) | **10 slag** (3 från Robottågets resultat) |

## Vad som upptäcktes i FÖRE-bilderna och förbättrades

1. **Kvarliggande Robottåget-HUD i Robotfältet & Zombietåget** (\`18-before\` → \`18-after\`, \`19-before\` → \`19-after\`): Tidigare visades Robottågets gamla poäng- och statistikpanel ("Taggar ×10 · 425 robotar") kvar i hörnen när man gick vidare till Robotfältet eller Zombietåget. Nu visas \`.train-panel\` endast när aktivt läge är \`train\`.
2. **Dubbla överlappande texter i 2-valsmenyer** (\`12-before\` → \`12-after\`, \`16-before\` → \`16-after\`, \`17-before\` → \`17-after\`): \`setChoice\` anropade både \`showChoices\` och \`setHint\`, vilket gjorde att både den mörka hint-pillen och den vita prompt-texten låg ovanpå varandra. Nu uppdaterar \`setHint\` enbart valprompten när 2-valsmenyn är öppen.
3. **Skylttext som krockade med pilarna + saknade visuella symboler** (\`12\`, \`16\`, \`17\`): Längre texter som *Meny & fler spel*, *Zombietåget* och *Hopprunda (5)* krockade med pilarna på trä- och emaljskyltarna. Textytan är nu förskjuten bort från pilarna och varje 2-vals-skylt har fått en tydlig ikonbricka (🏆, 🐴, 🔁, 🗺️, ⚡, 🧟) så även barn som inte läser kan skilja valen åt.
4. **Hint-pillen täckte golfbollen i Blockkaos** (\`04-before\` → \`04-after\`): Hint-bannern låg rakt över bollen längst ned. I alla 3D-lägen i Arena, Ponny och Robotfältet/Zombietåget ligger bannern nu högst upp med större och mer lättläst text på golfduk.
5. **Vit boll på vit is i Bandy och Hockey** (\`08-before\` → \`08-after\`, \`09-before\` → \`09-after\`): Golfbollen på peggen smälte ihop med den ljusa isen. Nu ligger en mörk kontrast-utslagsmatta och en lysande "redo att slå"-ring direkt runt peggen (samt i Blockkaos, Fotboll, Knattecupen, Runt hagen, Robotfältet och Zombietåget).
6. **Tydligare återkoppling vid första raka slaget (1 av 2)** (\`02b-before\` → \`02b-after\`): Första raka slaget pulserar nu \`← Tillbaka\`-skylten i guld med en tydlig \`1 / 2\`-bricka.
7. **Måltydlighet i 3D-arenorna:** Gyllene målcirklar i kryssen i Fotboll (\`06-after\`), gyllene basband på stödpelarna i Blockkaos (\`04-after\`), en hög lysande ljuspelare på energikärnan i Robotfältet (\`18-after\`), neonguider längs banan i Zombietåget (\`19-after\`) samt takbelysning i Hockeyhallen (\`09-after\`). I Ponnyhagens undermenyer (\`10-after\`, \`11-after\`) är skyltarna dessutom lyfta så att de inte längre krockar med \`Tillbaka\`-skylten.

## Vad som fortfarande skaver (tas vidare)
- Vägarna in till Knattecupen/Runt hagen (via Ponnyhagen) och Robotfältet/Zombietåget (via Robottåget) fungerar med enbart boll men kräver fler slag än de sex direktvalen; en vuxen kan alltid hoppa snabbare med tangentbord/klick, och vi håller antalet val till max två åt gången.
- I Bandy och Fotboll är kameravinkeln och bollkänslan under själva bollflykten ännu inte finjusterad – det tar vi direkt i UX-iteration 2.

