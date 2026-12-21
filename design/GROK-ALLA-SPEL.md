# Swingworld – bygg tio spel och genomför fyra UX-iterationer

Arbeta direkt i befintliga Swingworld i /Users/johan/swingworld. Du ansvarar för speldesign, implementation, grafik, ljud och verifiering. Leverera en körbar version där samtliga tio lägen går att välja, spela, avsluta och spela igen. Fortsätt efter planering och efter varje delmål. Bevara användarens pågående ändringar. Ändra bara sådant som hör till uppdraget.

## Känslan vi vill åt

Barnet ställer upp en riktig golfboll, ser något det vill träffa och slår. Redan efter första försöket ska barnet kunna upptäcka vad som händer om nästa slag blir rakare, längre eller mjukare. Målet är att barnen ska vilja slå en golfboll till. Låt lek, rörelse och ljud förklara mer än text. En kort rullare ska få en begriplig reaktion. Ett riktigt bra slag ska kännas fantastiskt och ge en synlig fördel.

## Börja i den befintliga versionen

1. Läs README.md och granska src/catalog, src/nav, src/core, src/physics, src/modes, src/ui, src/style.css och server. Starta spelet med npm run dev. Spela igenom de aktiva lägena och kör testerna innan större ändringar. Dokumentera utgångsläget.
2. Öppna och studera design/varldskarta.png, design/startmeny.png (Äventyr), design/arena.png, design/ponnyhagen.png, design/matning.png, de fyra karaktärsbladen i design/sol och design/implementation/robottaget-effekter.png. Den sista visar is och eld överst, taggar och vatten nederst. Originalen ska ligga kvar. Ta egna aktuella bilder av spelet för jämförelsen.
3. design/GROK.md är en äldre brief för menyernas formspråk. I det här uppdraget ska även de planerade lägena bli spelbara. Utgå från nuvarande kod där äldre dokument beskriver ett tidigare beteende.
4. Skriv en kort checklista i design/implementation/ux/status.md med en rad per läge, teststatus, UX-varv och kvarvarande arbete. Håll den aktuell så att du kan återuppta uppdraget utan att börja om.

## Spelflöde och navigation

Behåll världskartan med Äventyr till vänster och Arena till höger. Behåll de snabba vägarna till Ponnyhagen och Robottåget. Låt exempelvis Äventyr öppna dessa direkt och erbjud de andra ponny- och robotlekarna via ett tydligt val i respektive spels befintliga meny eller efter rundan. Arena ska ge Blockkaos och Straffläggaren. Låt Straffläggaren öppna Fotboll eller Issport, därefter Bandy eller Hockey. Du får justera trädet om det förenklar spel med enbart boll. Dokumentera varje väg från Starta och testa varje väg i båda riktningarna. Ingen lång kedja av Fler.

Högst två val åt gången, båda läsbara från golfmattan med illustrerade motiv och tydliga pilar. Vänster och höger väljer. Behåll två raka slag för att backa i undermenyer, med begriplig återkoppling efter det första. Vid roten får barnet försöka igen. Okänd riktning gör inget val. Raka slag är fullvärdiga slag under spel. Ge även oändliga lägen en tydlig väg till paus och meny med bollen, utan att vanliga raka slag avslutar leken. Förslag för nya fria lägen är ett separat val vid naturliga delmål där fortsatt lek ligger först. Behåll Esc, synlig Tillbaka och testkontroller via ?dev=1.

## Tio spel som ska fungera

De två befintliga lägena ska behålla sitt fungerande spel. Följande regler för nya lägen är konkreta startförslag. Justera balans och timing utifrån speltesterna.

1. **Ponnyhagen.** Sol, Snö och Havre rör sig i en levande 3D-äng. Förutse var bollen stannar så att närmaste ponny börjar galoppera tidigt. Kontrollera avståndet igen när bollen stannar. Samma ponny sänker huvudet, hämtar, bär tillbaka och får äpple till vänster eller morot till höger. Direkt tillbaka till nästa golfboll efter tuggandet. Behåll två raka slag vid matvalet för Byt ponny eller Meny. Bevara alla animationer, ögonkontakt, hovkontakt, gräsrörelse och skuggor. Utöka med nya raser via data och gemensamma animationsnamn.
2. **Knattecupen**, även kallad Ponnycupen. Låt barnet välja hopprunda med valbart antal hinder eller fri hoppning. Vid boll redo vänder ponnyn mot nästa hinder. Vid slag reagerar den direkt, tar sats och hoppar. Slagets längd och timing påverkar språnget. Korta slag ger ett litet hinder och en rolig landning. Visa förloppet med hinderflaggor. Rundan slutar med ärevarv och möjlighet att spela igen.
3. **Runt hagen.** Nästa golfslag startar där bollen stannade. Vrid kameran bakom bollen mot nästa naturliga mål. Låt barnet upptäcka stigar, bäck, bro och stall med sin ponny. En kort rullare flyttar också fram bollen. Erbjud enkel återplacering om bollen fastnar. Testa tre slag i följd utan återställning.
4. **Robottåget.** Fem stationer i framtidsstaden. Behåll liten vit golfboll med gropar på peg, kamera bakom bollen, uppmätt riktning, spinn, synligt spår och smal träffkorridor. Längre slag ska nå fler robotar. Slumpa is, eld, taggar eller vatten inför varje slag. Bevara frysning och splittring, eldexplosion med glöd, metallbitar med gnistor och vattenkaskader med ringar. Samma bana ska ge samma antal träffar oavsett element. Skydda de fungerande effekterna i src/modes/train. Fem slag följs av resultat, Spela igen eller Meny.
5. **Robotfältet.** En öppen träningsarena med en sammanhängande svärm. Gör skillnaden mot tåget tydlig. Efter varje slag ligger den röjda korridoren kvar. Barnet kan sikta på nya fält, öppna en väg till en lysande kärna och jämföra täckning efter fem slag. Redan träffade robotar ger inga nya poäng. Visa hela mönstret kort från ovan efter rundan.
6. **Zombietåget.** En lekfull nattvärld med egna tecknade figurer, studsande hattar, komiska reaktioner och konfetti. Låt golfbollen förvandla sömniga zombier till dansande vänner. Ge poäng för sammanhängande träffar längs banan. Barnvänligt, utan blod eller skrämsel. Återanvänd tågets fysik och resurshantering men ge läget egen rytm, silhuett, färgskala och ljud.
7. **Blockkaos.** En egen förstörbar 3D-värld med färgstarka torn, broar och bågar. Bollen slår hål där den faktiskt träffar. Korta slag kan slå undan ett stöd, långa kan tränga genom flera väggar. Låt delar som tappar stöd rasa, studsa och komma till vila. Spara skadan mellan slag och belöna smarta träffar. Låt barnet bygga upp världen igen eller gå till nästa konstruktion. Begränsa mängden aktivt bråte.
8. **Straffläggaren – fotboll.** Fem straffar med animerad målvakt, nät som reagerar och en publik som följer bollen. Behåll golfbollen vid utslag. Översätt riktning, loft och fart begripligt till målområdet. Använd en liten förlåtande marginal vid stolparna och låt även rullare gå i mål. Visa var skottet tog och låt räddningar, stolpträffar och mål kännas olika.
9. **Bandy.** Stor ljus utomhusrink, brett mål och orange matchboll efter golfträffen. Utnyttja stora ytor och lång glidning. Låt barnet sikta genom portar på isen före målet och belöna placering. Behåll ett synligt samband med golfbollens ursprungliga riktning.
10. **Hockey.** Inomhusrink med sarg, mindre mål och puck efter golfträffen. Gör sargstudsar till en egen skicklighet. Låt direktmål och mål via sarg ge olika återkoppling. Använd kortare, snabbare förlopp än i bandy. Kontrollera att pucken alltid syns mot isen.

## Gemensam teknik och golfkänsla

- Behåll Vite, TypeScript, Three.js och GameMode. Registrera alla lägen med stabila id:n, typade fabriker, namn, grupp och egna förhandsbilder. Återanvänd befintlig menyhistorik och validering. Undvik en växande kedja specialfall i Game.ts. En ny sport ska kunna registreras utan omskrivning av navigationen. Aktivera en post när den går att spela från start till avslut.
- Behåll SwingBus och den passiva avläsningen av ProTee VX och GSPro. Skriv aldrig till deras filer. Behåll statusindikatorerna. Ge omedelbar neutral respons vid shotImpact. Använd riktningen först vid shotRegistered. Ett slag får utlösa högst en handling. Hantera saknad redo-signal, dubbletter, sena händelser och vybyte under animation. Behåll lokalt testläge utan hårdvara.
- Återanvänd launchFromShot, createBallState och stepBall med SI-enheter, gravitation, luftmotstånd, Magnuslyft, sidoskruv, avtagande spinn, studs och rullmotstånd. Låt rörelsen bromsa naturligt. Separera sporternas anpassningar, kartans skala och arkadbonus från grundfysiken. Ingen automatisk styrning mot robotar eller block.
- Kameran står bakom golfbollen vid utslag och följer banan bakifrån i bollspelen. Behåll en liten vit golfboll med tydliga gropar. Ge plats för det som träffas. Närbilder vid matning och resultatöversikter får egna kameror. Undvik hopp i kameran, kraftigt skak och blinkande helskärmseffekter.
- Visa slaglängd, eventuell spellängd med tydlig multiplikator, bollfart, utgångsvinkel och en liten animerad sidovy i de lägen där det hjälper. Använd GSPro TotalDistance när tillgänglig. Märk simulerad längd Beräknat. Robottåget visar ×10 och komprimerar långa banor visuellt. Förklara skillnaden i README. Inga påhittade mätvärden. Håll statistik borta från matningsvyn och viktiga spelmål.
- Ge varje värld egen belysning, djup, förgrund, material, animationer och ljud. Använd egna eller licensierade resurser och dokumentera källor. Behåll rörelse och interaktiva objekt i 3D. Rendera svensk text dynamiskt. Prioritera snabb respons framför långa övergångar. Återanvänd resurser och frigör ljud, händelselyssnare, timers, geometri och material när lägen lämnas.

## Genomför fyra riktiga UX-varv

Kör först en komplett spelbar version. Gör sedan följande fyra varv i den körbara appen. I varje varv ska du spela, ta egna bilder, identifiera konkreta problem, ändra koden, spela om samma situation och jämföra. Använd samma testslag, kamera och vid behov samma slumpfrö för jämförelsen. Spara bilder och korta anteckningar i design/implementation/ux/01 till 04. Ange vad som blev bättre och vad som fortfarande stör. Behåll fungerande lösningar när en ändring försämrar upplevelsen.

1. **Kan ett barn förstå nästa slag?** Börja från Starta och nå varje lek med bollen. Betrakta skärmen utan att läsa texten. Förtydliga oklara mål, sidoval, väntan på boll, återkoppling på felriktning, avslut och omspel. Räkna antal slag till första spelbara handlingen. Simulerad genomgång ska beskrivas som sådan.
2. **Känns det som mitt golfslag?** Prova kort rullare, vänster, rakt, höger, hög chip, skruv och långt slag i relevanta lägen. Granska bildrutor vid utslag, under flykt och vid kontakt. Justera kamerans höjd, bollens synlighet, tempo, ljud och poäng. Följ bollen även genom en tät effekt.
3. **Ser det bra ut på golfduken?** Jämför med referenserna i 1920×1080, 1920×1200 och 1440×1080. Granska silhuetter, ljusriktning, markkontakt, gräs, läsbarhet, långa svenska namn, överlapp, kontrast och projektormarginaler. Ta om bilderna efter justering. Se särskilt över entrén, matningen, största explosionen, blockraset och målvaktsräddningen.
4. **Vill man spela en gång till?** Spela om varje läge minst två gånger. Testa långsam spelare, snabba följdslag, avbruten runda och många byten mellan världar. Korta onödig väntan. Mät bildtider vid 1080p i de tyngsta sekvenserna, redovisa median och 95:e percentil samt testmiljö. Sikta på 60 bilder/s. Kontrollera minne, dubbelljud och kvarvarande objekt. Sänk först bakgrundsdetaljer och partikelmängd vid behov.

## Verifiering och leverans

Kör npm run build, npm run test:physics, npm run test:flow och npm run test:replay. Uppdatera tester som fortfarande förväntar sig Kommer snart i Arena. Lägg till tester för alla nya lägen. Behåll tidigare kontroller för hårdvaruflöde, menyval och befintliga spel. Testa minst följande.

- Alla tio lägen nås från roten och kan lämnas med bollen. Inga tomma grenar, dubbla id:n, låsta tillstånd eller fördröjda val i nästa vy.
- Tre matningar utan avbrott, rätt ponny vid matning, varje ponny kan hämta, hopp med och utan slut samt bevarad bollposition i Runt hagen.
- Fyra roboteffekter på samma bana ger samma träffantal, fler träffar vid längre jämförbara slag, ingen dubbelräkning i Robotfältet, korrekta femslagsresultat och nollställning vid omspel.
- Blockras och återuppbyggnad, korrekta mål, räddningar och missar, bandyportar samt hockeymål via sarg. Ett mål ska räknas exakt en gång.

Leverera en uppdaterad svensk README med start, kontroller, menyvägar, testning och hur ett elfte läge registreras. Avsluta med tabellen över alla tio spel, länkar till verkliga före- och efterbilder, fyra korta UX-slutsatser och testresultat. Skilj på automatiska tester, egen visuell granskning, faktiska användartester och liveprov med VX. Om hårdvara saknas, fortsätt med inspelade och simulerade slag och skriv exakt vad som återstår på golfduken. Påstå bara att sådant du faktiskt har genomfört är klart.
