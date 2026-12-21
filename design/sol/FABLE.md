# Bygg ett modulärt hästsystem i Blender med Sol som första karaktär

Du är karaktärsartist, animatör och teknisk artist. Bygg en redigerbar, riggad 3D-ponny som känns igen både på avstånd i Ponnyhagen och när hon kommer fram till barnet för att få en morot. Leverera en Blender-master och en fungerande GLB för Three.js. Arbeta i /Users/johan/swingworld om projektet finns tillgängligt. Utgå annars från den uppackade mappen med detta dokument. Behåll originalfiler och befintligt spel orörda.

## Börja med bilderna

Öppna alla sex bilder visuellt. De fyra första ligger bredvid denna fil. De två sista ligger en nivå upp.

- 01-kropp.png visar en hel rotation i steg om 45°. Använd front, båda profilerna och bakifrån för proportioner. Kontrollera volymerna i de fyra sneda vyerna.
- 02-ansikte.png styr ansiktets form, ögon, bläs, blinkning, huvudlutning och matkontakt.
- 03-ovan-under.png ger stöd för bröstkorgens bredd, benens placering och manens fall.
- 04-raser.png visar åtta möjliga silhuetter. Bilden är en stilreferens, inte en gemensam måttskala.
- ../ponnyhagen.png visar hur silhuetten och färgerna ska läsas i spelkameran.
- ../matning.png är facit för Sols personlighet, blick och ljussättning i närbild.

Bilderna är genererade konceptstudier. Vinklar, benställning, hår och teckning kan variera. Bygg en och samma anatomiskt trovärdiga kropp. Följ helkroppsbladet för silhuetten och ansiktsbladet för huvudets detaljer. Lås en gemensam bläs och en enda benställning. Hovarna ska vara hästhovar med sammanhängande hovvägg, sula och stråle. Kopiera inga tvetydiga skåror från undersidan. Använd bilderna som referensplan och håll dem utanför exporten.

## Gör det enkelt att skapa fler hästar

Leverera Sol i full kvalitet först. Följ hennes individuella blad om rasöversikten avviker. De andra sju är framtida karaktärer.

- Skilj på kroppstyp, ras och individ. Spara Sols profil med stabilt id, kropp, mankhöjd i meter, man, pannlugg, svans, hovskägg, päls, teckningsmasker och animationer. Dokumentera hur en ny häst läggs till.
- Dela materialgrupper och namnge fästpunkter. Håll bläs, strumpor och skäckmönster åtskilda från grundfärgen. Tillåt byte av hårdelar utan att skulptera om kroppen. Baka den valda kombinationen för GLB.
- Dela benens funktioner, namn och klippnamn. Tillåt egna viloposer, proportioner, vikter och rörelseklipp per kroppstyp. Använd separata grundmodeller när anatomin kräver det. Överför rörelser och korrigera hovkontakter, steglängd och räckvidd per kropp. Bevara plats för rasspecifika gångarter.
- Prova systemet med två enkla silhuettstudier bredvid Sol i samma skala, ett långbent varmblod och en bred ardenner. Visa också ett manbyte på Sol utan att ändra originalet. Märk testerna som skisser och dokumentera vad som kan återanvändas.
- Om spelet normaliserar alla till 1,72 m, föreslå en separat ändring med gemensam världsskala och kameran placerad utifrån ögon och mule. Behåll storleksskillnaderna mellan raser. Ändra inte spelkod eller bollfysik.

## Arbetsmetod

Kontrollera först faktisk Blender-version, tillgängliga verktyg och om du kan köra Blender och se egna renderingar. Använd Blender direkt eller via bpy. Om Blender saknas, leverera körbara, versionsangivna skript och exakta körinstruktioner samt ange vilka konstnärliga steg som återstår. Påstå bara att du skapat eller testat filer som faktiskt finns. Använd inga betaltjänster och ladda inte upp projektfiler externt utan mitt godkännande.

1. Skapa en separat arbetsmapp work/sol med versionssparningar. Sätt scenen i meter, mark vid Z=0, rot mellan hovarna och en dokumenterad framåtriktning. Sikta på cirka 1,05 m mankhöjd som arbetsmått. Ställ upp ortografiska kameror med enhetlig skala och en separat porträttkamera. Håll ljus, referenser, rigg, matrekvisita och exportobjekt i egna samlingar.
2. Börja med en neutral skulptur. Kort stark rygg, mjuk rund buk, fylligt kors, rejäl bringa, korta stadiga ben, väl definierade haser och kotor. Låt skuldrorna röra sig naturligt vid steg. Sol är en liten shetlandsponny med ungdomlig charm. Håll hals och nos tillräckligt långa för att hon ska kunna plocka upp en boll. Kontrollera räckvidden tidigt.
3. Prioritera porträttet. Skulptera mjuka kinder, välvda ögonlock som följer ögongloben, mörkt kastanjebruna iris med djup och reflektion från ljuset, lite synlig ögonvita, mjuk underläpp, rörliga näsborrar och små känselhår. Munnen ska vara vänlig i vila utan ett fast mänskligt leende. Rendera front, profil och nyfiken trekvartsvy. Jämför ögonavstånd, noslängd, pannlugg och öron mot 02-ansikte.png. Justera och rendera om innan du fortsätter.
4. Pälsen är varm kopparfux med ljusare buk. Bläsen börjar brett i pannan, smalnar av och breddas mot den persikorosa mulen med mjuk gråbrun kant. Fyra gräddvita strumpor och mörka hovar. Man och svans är linblonda med honungsfärgade rötter, överlappande böjda lockar och ljusa tunna toppar. Låt merparten av manen falla åt Sols vänster. Lämna ögonen synliga när hon böjer huvudet. Ingen utrustning.
5. Gör en sammanhängande deformerbar kropp med rena kantloopar vid ögon, mun, käke och leder. Separata ögon, man och svans. Skapa UV och måla pälsriktning. Behåll redigerbara hårkurvor i mastern. För realtid, använd modellerade lockar med ett fåtal hårkort längs silhuetten och baka detaljer till basfärg, normal och roughness. Testa alpha mask mot ljus och mörk bakgrund. Undvik inbakade highlights och skuggor från en specifik scen. Använd vanliga glTF-material. Börja kring 30–80 tusen trianglar totalt som riktvärde. Redovisa faktiskt antal, texturstorlekar och material. Behåll ansiktet läsbart även när pälsstrån förenklas.

## Rigg och rörelse

Läs src/modes/pony/HorseActor.ts, PonyMode.ts och src/core/assets.ts om de finns. Kontrollera rörelselogiken i den aktuella versionen. Befintliga GLB-filer i public/models kan användas för lokal jämförelse. Anpassa rörelser till Sols benlängd och tyngdpunkt.

- Skapa kontroller för rygg, bäcken, skuldror, hals, öron, ögon, käke, ben med hovlåsning, man och svans. Skilj på kontrollrigg och ben som exporteras. Baka animerade kontroller på exportbenen. Säkerställ unika nodnamn Head, Neck1, Neck2, Ear1.L, Ear1.R, Tail1 och Back. Lägg till MouthSocket mellan läpparna som följer mulen. Kontrollera benens namn även efter inläsning i Three.js.
- Skapa blinkning per öga, mjuk käköppning, läpprörelse och tuggning med ben eller exporterbara shape keys. Testa ett slutet ögonlock utan att ögat sticker igenom. Låt öron och pannlugg reagera med liten fördröjning. Undvik dubbla rörelser där spelet redan styr huvud och öron.
- Skapa separata namngivna klipp enligt tabellen. Använd 30 fps som utgångspunkt. Gångarter spelas på stället eftersom spelet flyttar ponnyn. Dokumentera avsedd hastighet och hovkontakter. Kontrollera med framåtrörelse i testscenen att hovarna står still i markfasen.

| Exakt klippnamn | Rörelse |
| --- | --- |
| Idle | Lugn andning, tyngdskifte, mjuk blinkning, sömlös loop |
| Idle_2 | Nyfiken huvudlutning och ett lyssnande öra, återgå till vila |
| Idle_Headlow | Sänkt huvud, söker bollen i gräset, loop |
| Walk | Fyrtakt, naturlig nick och följsam svans, loop |
| Gallop | Tydlig frånskjutning, svävmoment, landning och följdrörelse i manen, loop |
| Eating | Ta emot mat, slut läpparna, mjuk tuggning och nöjd blinkning |
| Idle_HitReact_Left | Kort vänlig reaktion åt vänster |
| Idle_HitReact_Right | Motsvarande åt höger |

Lägg gärna till PickUpBall, CarryBall, FeedApple och FeedCarrot när kärnklippen fungerar. Prova munfästet med lös boll, äpple och morot i Blender. Maten ska möta läpparna, inte gå genom kinden. Exportera själva ponnyn utan rekvisita. Ange kontaktbildruta för varje interaktion. Beskriv hur spelet kan använda MouthSocket eftersom befintlig mouthWorld uppskattar positionen från Head. Nya klipp kräver separat inkoppling i spelet.

## Leverans och godkännande

- Spara work/sol/Sol_Master.blend med packade eller relativa resurser och work/sol/Sol_Game.glb med mesh, material, skelett, ansiktsrörelser och separata klipp. Behåll redigerbar master innan du bakar.
- Rendera en ny kontaktkarta från samma färdiga modell i åtta riktningar, ovanifrån och underifrån. Leverera också en belyst närbild, en helbild och ett kort rörelseprov med gång, galopp och matning. Visa neutral studiobelysning samt varmt motljus som i hagen. Spara resultaten i work/sol/previews.
- Importera GLB i en tom scen och testa den i en isolerad Three.js-vy med GLTFLoader om projektet är tillgängligt. Kontrollera att alla åtta klipp har rörelse, att ögonlock och mun fungerar, att manen är synlig från båda sidor och att inga referensplan eller riggkontroller följer med. Prova tre oberoende kloner. Kontrollera spelstorleken efter HorseActors skalning till 1,72 m totalhöjd och kontrollera att öron, hovar och mat ryms i kameran.
- Spara en kort svensk rapport i work/sol/README.md med filer, bilder, testresultat, kvarstående problem, källa och licens för eventuella externa delar samt hur Sol kan kopplas in utan att ersätta reservmodellen. Skilj tydligt på Blender-rendering och faktisk realtidsbild. Visa det som verkligen skapats och fortsätt förbättra avvikelser som syns i dina prov.
