# UX-iteration 2 – "Känns det som mitt golfslag?"

> **Metod:** Deterministiska testslag (kort rullare \`1\`, vänsterslag \`2\`, högerslag \`3\`, kraftig drive \`4\`, medelslag \`Space\`) i den riktiga körbara appen i 1920×1080 med exakta före- och efterbilder i utslag, mitt i bollflykten och i träffögonblicket.

## Vad som upptäcktes i FÖRE-bilderna och förbättrades

1. **Tunn 1 px bollspår-linje i alla nya 3D-lägen** (\`01-before\` → \`01-after\`, \`03\`, \`05\`, \`07\`, \`10\`): WebGL ritar \`THREE.Line\` som 1 pixel bred, vilket gjorde bollspåret nästan osynligt mot is i Hockey (\`07-before\`) och gräs/himmel i Blockkaos och Knattecupen. \`BallTrail\` i \`src/modes/shared/golfBallMesh.ts\` är nu uppgraderad till ett **3D-korsat lysande spårband (\`THREE.Mesh\`)** som smalnar av bakåt och syns tydligt från alla kameravinklar.
2. **Inaktuell poäng i \`.shot-stats\` vid mål och träff** (\`02-before\` → \`02-after\`, \`04-before\` → \`04-after\`, \`06-before\` → \`06-after\`): Tidigare visade statistikrutan uppe till höger fortfarande \`Mål 0 / 1\` eller \`Poäng 0\` samtidigt som banderollen firade \`MÅÅÅL!\` eller \`PORT-MÅÅÅL! +100 poäng!\`. Nu uppdateras \`.shot-stats\` direkt i träff-/målögonblicket i Fotboll, Bandy, Hockey och Blockkaos.
3. **Sidovy-bana (SVG-kurva) i \`.shot-stats\`**: Statistikrutan i de nya 3D-lägena har nu en tydlig sidovy-kurva utifrån utgångsvinkel och slaglängd samt tydlig \`Beräknat\`/\`GSPro\`-märkning och större text för golfduk.
4. **Boll- och puckkontrast samt träffkänsla**:
   - Golfbollen i \`createGolfBall\` fick ett mjukt ljust emissionslyft så att de dimplade ytorna syns klart även i skugga och bland fallande block.
   - Bandybollen i \`BandyMode\` gjordes något större (radie \`0.19\`) och mer intensivt cerise-orange mot den vita isen.
   - \`BlocksMode\` fick en kort dämpad kameraskakning vid tornträff så att en kraftig drive verkligen känns i duken.

## Vad som fortfarande skaver (tas vidare till UX-varv 3–4)
- I 1920×1200 och 1440×1080 behöver skyltarnas och statistikrutans proportioner kontrolleras mot 16:9-duken (UX-varv 3).
- Bildtider (median och 95:e percentil i 1080p) under tunga sekvenser samt snabb omspelning och minnesstädning verifieras i UX-varv 4.

