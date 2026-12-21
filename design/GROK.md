# Bygg Swingworlds spelbara världskarta och ge Ponnyhagen samma grafiska kvalitet

Arbeta direkt i befintliga Swingworld i /Users/johan/swingworld. Du ansvarar för både visuell form och implementation. Öppna alla fem PNG-filerna som namnges nedan och studera dem visuellt innan du kodar. Genomför ändringarna, kör spelet, granska skärmbilder och förbättra resultatet tills det fungerar på en stor golfduk. Leverera körbar kod, grafik och tester i projektet.

## Så ska det kännas

Ett barn lägger upp en riktig golfboll och ser en solbelyst dal full av äventyr. Barnet som ännu inte läser känner igen ponnyn, tåget, klossarna och fotbollsmålet. Ett slag åt vänster tar oss närmare ponnyn och tåget. Ett till åt vänster öppnar Ponnyhagen. Nästa lilla rullare startar leken. Barnet ska förstå sambandet mellan sitt slag och det som händer på duken.

## Använd alla fem bilderna som visuellt facit

1. **design/varldskarta.png** är huvudmenyn efter Starta. Ponny och tåg till vänster under Äventyr. Klossar och fotbollsarena till höger under Arena. Behåll den öppna siktlinjen genom dalen, sjön, bergen och bollen i mitten.
2. **design/startmeny.png** är undermenyn för Äventyr, trots filnamnet. Här har vi kommit närmare. Ponnyn lutar sig över staketet till vänster och roboten vinkar från tåget till höger. Skyltarna heter Ponnyhagen och Robottåget.
3. **design/arena.png** är undermenyn för Arena. Följ bildens komposition och ge den högra skylten extra bredd så att hela namnet och pilen ryms. Lägg statusen ”Kommer snart” i ett separat lager som försvinner när respektive spel aktiveras. Ett färgstarkt klosstorn som träffas av en golfboll till vänster och en fotbollsplan med mål och läktare till höger. Skyltarna heter Blockkaos och Straffläggaren. Behåll samma ljus, horisont, logotyp, material och proportioner.

4. **design/ponnyhagen.png** visar spelvyn före slaget. Placera Sol till vänster, två ponnyer längre bort och bollen på gräset i nedre mitten. Håll hela rullvägen fri. Låt det röda stallet, björken, sjön och fjällen knyta ihop menyn med spelplatsen. Visa en kort instruktion högst upp. Använd ”Slå ut bollen!” om närmaste ponny hämtar så att texten inte lovar en specifik hämtare.
5. **design/matning.png** visar belöningen efter hämtningen. Kameran möter rätt ponny i ögonhöjd. Båda öronen, blicken och mulen syns mellan två trästolpar. Ett stort rött äpple och vänsterpil till vänster, en orange morot med blast och högerpil till höger. Visa ”Äpple”, ”Morot” och ”Slå åt vänster eller höger” dynamiskt. Ingen logotyp eller golfboll i denna vy. Sol är exemplet på bilden. Behåll färg och identitet på den ponny som faktiskt hämtade bollen.

Sikta på samma detaljrikedom och djup som i bilderna. Varmt motljus, skarpa silhuetter, frodigt gräs, trä med synlig ådring och mörkblå emalj med lysande kant. Skyltarna står i landskapet. Undvik generiska kort, navigationsfält och synliga utvecklarverktyg.

### Grafik som går att återanvända

- Bevara originalbilderna. Skapa separata resurser för rena bakgrunder, logotyp, skyltar utan text, pilar och rörliga detaljer. Använd gärna högupplösta illustrerade bakgrunder med separata förgrundslager och befintlig Three.js där det tillför något. Använd tillgängliga bildverktyg vid behov. Dokumentera ursprung och licenser för nya externa resurser.
- Alla namn, instruktioner och tillstånd ska renderas dynamiskt. Ingen gammal text får lysa igenom. En platt skärmbild med osynliga klickytor uppfyller inte uppdraget. Om grafiska verktyg saknas, bygg bästa fungerande version med lokala resurser och redovisa exakt vilka lager som behöver förfinas.
- Utgå från 16:9. Placera skyltarnas mitt ungefär vid 22 och 78 procent av bredden och 64 procent av höjden. Visa ”Slå åt vänster eller höger” en gång, med tydlig kontrast och marginal till nederkanten. Anpassa kompositionen även för 16:10 och 4:3. Kontrollera särskilt långa svenska namn, åäö och projektorns kanter.
- Ge världen liv med några få lugna rörelser, exempelvis ett blinkande öga, en vinkning och solglitter på sjön. Vid val får den valda skylten ljus och ljud, sedan rör sig kameran mjukt mot målet och nästa vy tonar in. Sikta på 0,5–0,9 sekunder. Undvik att tänja hela bilden eller spela upp långa sekvenser mellan slag. Förladda nästa vy och återanvänd resurser.

## Gör Ponnyhagen spelbar i samma stil

Börja grafikjobbet med ett prov av den svåraste bilden, Sol i matningsvyn. Granska src/modes/pony/HorseActor.ts, PaddockWorld.ts, PonyMode.ts och src/core/assets.ts. Dagens två GLB-modeller har vardera 2 182 trianglar och 26 animationsklipp men inga inbäddade bildtexturer. Bevara dem som reserv. Bedöm närbilden på duken innan du lägger tid på detaljer långt bort.

- Prioritera en detaljrik riggad ponny med rund mule, vit bläs, separata ögon med ljusreflexer, blinkningar, rörliga öron och käke. Bygg man och pannlugg med formade hårlockar och texturerade hårkort för fina strån. Använd målad pälsriktning, normalkarta, varierad glans och varmt kantljus. Kontrollera ögonkontakt och silhuett i rörelse. Behåll samma karaktär i helbild och närbild.
- Om en lämplig modell finns, kontrollera licens, skala, skelett, animationsnamn, hovkontakt och fästpunkt vid munnen. Anpassa eller överför nödvändiga klipp. Om modellen saknas, gör bästa spelbara provet med befintliga resurser och dokumentera exakt vad en 3D-artist behöver leverera. Stanna inte där. Färdigställ miljö, kamera, mat och spelflöde.
- Håll boll, mark, ponnyer och mat interaktiva i 3D. Använd en ren förberäknad fjärrvy för fjäll och sjö, separata djupskikt för träd och stall samt riktig geometri för staket och närliggande gräs. Matcha solriktning och markskuggor. Undvik att ponnyer, skyltar eller bollar finns kvar i bakgrundsbilden.
- Vid återkomst, för kameran lugnt till matningsläget. Låt ponnyn blicka mot vald mat, ta den med mulen, tugga och sedan återgå direkt till nästa slag. Testa båda sidor och alla ponnyer. Undvik att mat passerar genom huvudet. Om närbilden blir för tung, prova förrenderade sömlösa väntesekvenser och separata ätsekvenser från samma 3D-modell med matchande kamera. Håll valen interaktiva och reagera direkt på träff.
- Jämför samma utsnitt före och efter. Dokumentera bildtid under hämtning och matning, upplösning och vilken dator som användes. Sikta på 60 bilder/s vid 1080p. Sänk först gräsdensitet, skuggupplösning och detaljer i fjärran vid behov. Redovisa vad som faktiskt renderas i realtid och vad som är förrenderat. Använd aldrig inspirationsbilden som bevis för den körbara vyn.

## Bygg ett menysystem som kan växa

Läs först src/core/Game.ts, events.ts, hardware.ts och input.ts, src/modes/types.ts, src/modes/menu/MenuMode.ts, src/ui/overlay.ts, src/style.css och server/flowTest.mjs. Följ projektets TypeScript-, Vite- och Three.js-struktur. Behåll befintliga spel och den passiva simulatorintegrationen. Undvik orelaterade omskrivningar.

Separera spelkatalog, navigering och presentation. Flytta de hårdkodade menyvalen ur Game.ts. Låt samma menykomponent visa alla nivåer. Använd stabila id:n och typade data. Följande är en skiss på innehållet, anpassa syntaxen efter projektet.

```text
world      Äventyr → adventure       Arena → arena
adventure  Ponnyhagen → pony         Robottåget → train
arena      Blockkaos → blocks        Straffläggaren → penalties
```

- En grupp beskriver namn, bildresurser, tema och ordnade barn. Ett spel beskriver namn, förhandsbild, status och koppling till en fabrik som skapar befintlig GameMode. Låt spelregistret vara källan för spel-id:n. Undvik växande if/switch-kedjor och parallella manuella listor.
- Ponnyhagen och Robottåget ska starta sina riktiga spel. Blockkaos och Straffläggaren är planerade. Visa ”Kommer snart” tydligt vid respektive skylt. Vid val, visa en kort förhandsvisning och återgå automatiskt till Arena. Erbjud direkt väg tillbaka. Bygg inga nya fullständiga minispel i detta uppdrag.
- Visa alltid högst två stora val. Visa två barn direkt. Vid fler barn, använd namngivna undergrupper när de finns och dela annars listan automatiskt i två jämnstora grenar med begripliga bildförhandsvisningar och namn. Undvik en lång kedja av ”Fler”. Ett ensamt spel kan visas med Tillbaka på andra sidan. Dölj tomma grupper. Validera dubbletter, saknade referenser och cykler.
- Använd en historik för att gå upp en nivå. I undermenyer ger första raka slaget ”Sikta lite åt sidan · Slå rakt igen för att gå tillbaka”. Nästa raka slag i följd går tillbaka. Nollställ räknaren vid sidoval och vybyte. Vid roten ger rakt slag bara ett nytt försök. Okänd riktning får aldrig välja eller backa. Behåll Esc och tangentbordets testläge. Visa testknappar enbart i utvecklarläge.
- Ett nytt spel ska kunna läggas till med sin spelmodul, resurser och en registrering i rätt grupp. Generera fungerande standardlayout om specialmålad bakgrund saknas. Visa i ett test hur en tredje post i Arena, exempelvis Hockey, blir nåbar utan ändringar i navigeringskod eller CSS. Låt testposten stanna i testet.

## Bollstyrningen har företräde

Behåll SwingBus och nuvarande hårdvaruflöde. Ge direkt neutral bild- och ljudrespons vid shotImpact. Bekräfta sidan först vid shotRegistered med känd riktning. Korta rullare räknas. Ett slag får ändra högst en nivå. Lås inmatning under övergångar, ignorera dubbletter och förhindra att fördröjda händelser eller gamla timers gör ett val i nästa vy. Nästa riktiga slag ska fungera även utan separat redo-signal.

Bevara Ponnyhagens obrutna lek. Sol är förvald. Slå, låt ponnyn hämta, välj Äpple till vänster eller Morot till höger och fortsätt direkt med nästa boll. Ingen resultatmeny efter matning. Behåll två raka slag vid matvalet för Byt ponny eller Meny. Behåll Robottågets fem stationer och Spela igen eller Meny. Ett uttryckligt val av Meny går till världskartan. Håll menyernas regler för raka slag åtskilda från själva spelens regler.

## Verifiera och leverera

1. Kör npm run build, npm run test:replay och npm run test:flow. Uppdatera testerna för den nya vägen genom menyerna. Behåll tidigare kontroller för båda spelen. Testa också raka slag, okänd riktning, två snabba händelser under övergång, tillbaka, planerade spel och en katalog med minst åtta spel. Kontrollera att alla aktiva spel är nåbara.
2. Spela hela flödet med simulerade bollhändelser efter Starta. Vänster → vänster → kort rullare → höger ska ge morot. Gör minst tre matningar utan avbrott. Testa även vänster → höger → fem stationer → Meny. Verifiera att höger från roten öppnar Arena och att man kan lämna den med bollen.
3. Ta egna skärmbilder av alla tre menyer samt Ponnyhagen före slaget och vid matning i 1920×1080 och 1440×1080. Lägg dem i design/implementation/. Jämför visuellt med respektive originalbild, justera och ta om bilderna. Kontrollera att ingenting klipps, att texten bara visas en gång och att rätt skylt reagerar. Kontrollera även att upprepade menybyten inte samlar på sig ljud, timers eller WebGL-resurser.
4. Skriv en kort svensk guide i README med ett konkret kodexempel för att lägga till Hockey och en ny grupp. Redovisa ändrade filer, länka skärmbilderna och skilj på automatiska tester, visuell kontroll och test med riktig VX. Var tydlig med allt som inte kunde verifieras.

Arbeta fram till en spelbar implementation. Prioritera att alla fem referensvyerna känns igen direkt på duken och att barnet kan spela vidare med enbart bollen.
