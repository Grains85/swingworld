# Ursprung och licenser

## Golfbanornas former (OpenStreetMap)

Banornas grundformer bygger på kartdata:

- **Källa:** © OpenStreetMaps bidragsgivare, https://www.openstreetmap.org/copyright
- **Licens:** Open Database License (ODbL) 1.0, https://opendatacommons.org/licenses/odbl/1-0/
- **Vad som är gjort med dem:** hålen är omnumrerade, de flesta spegelvända, böjda och omskalade, med egna bunkrar, tees, namn och omgivningar. Ingen bana föreställer en namngiven klubb, och ingen klubb har godkänt eller samarbetat kring spelet.
- **Den bearbetade databasen** (`src/modes/fantasy/course/realCourses/` och `src/modes/fantasy/course/realCourses/maps/`) lämnas vidare under samma ODbL 1.0. Den som får spelet får också de filerna i läsbar form.
- **Höjder:** Copernicus DEM GLO-90 via Open-Meteo (https://open-meteo.com, CC BY 4.0). Innehåller ändrad Copernicus-information; © DLR e.V. 2010–2014 och © Airbus Defence and Space GmbH 2014–2018, tillhandahållen inom Copernicus av Europeiska unionen och ESA.

## Andras varumärken

GSPro, ProTee, TrackMan, Uneekor, SkyTrak, Foresight, Garmin, FlightScope, Full Swing, TruGolf, Square Golf och E6 Connect tillhör sina ägare. Namnen används bara för att tala om vad Swingworld går att koppla ihop med. Swingworld är inte knutet till eller godkänt av något av företagen.

# Modellursprung

## Häst och vit häst

- **Titel:** Horse och White Horse
- **Skapare:** Quaternius
- **Paket:** Ultimate Animated Animal Pack (juli 2021)
- **Licens vid ursprunglig publicering:** CC0 1.0 / Public Domain
- **Poly Pizza:** listar modellerna som Public Domain (CC0)
  - Horse: https://poly.pizza/m/qvTrSG9pZF
  - White Horse: https://poly.pizza/m/bEdE4rmZy9
- **Officiellt paket:** https://quaternius.com/packs/ultimateanimatedanimals.html
- **Nedladdade filer:**
  - `public/models/horse.glb` från https://static.poly.pizza/d37dbc87-ca61-4b2c-a2da-d2f0c4240bef.glb
  - `public/models/white-horse.glb` från https://static.poly.pizza/3edc2bd9-3378-4b43-a50d-d5e1f858562b.glb
- **Animationer som används:** Idle, Idle_2, Idle_Headlow, Walk, Gallop, Eating, Idle_HitReact_Left, Idle_HitReact_Right

Quaternius nuvarande webbplats publicerar en egen licens (QAL) som tillåter användning i spel men förbjuder återförsäljning av själva tillgångarna. Poly Pizza och den ursprungliga paketpubliceringen anger CC0. Swingworld använder modellerna inbäddade i spelet och säljer dem inte som fristående assets.

Övrig 3D i prototypen (hage, tåg, robotar, stad) är byggd i kod.

## Menybilder och ponnyvyer

Originalreferenserna `design/varldskarta.png`, `design/startmeny.png`, `design/arena.png`, `design/ponnyhagen.png` och `design/matning.png` är oförändrade.

De spelbara menylagren i `public/menu/` är nya illustrationer gjorda för Swingworld med bildverktyg, med referensbilderna som visuellt facit:

- `world.jpg`, `world-blink.jpg`, `adventure.jpg`, `adventure-blink.jpg`, `arena.jpg`, `default.jpg`
- `logo.png`, `sign-wood.png`, `sign-enamel.png`, `arrow-left.png`, `arrow-right.png`

Bakgrunderna är rena landskap utan text. Namn, pilar och ”Kommer snart” läggs på dynamiskt i spelet. Inga externa foton eller tredjepartsbilder har laddats ner för menyerna.

Ponnyhagens spelbara lager i `public/pony/` är nya illustrationer gjorda för Swingworld med samma visuella facit:

- `paddock.jpg`, `feed.jpg`
- `sol-feed.png`, `sno-feed.png`, `havre-feed.png`
- `sol-paddock.png`, `sno-hero.png`, `havre-hero.png`
- `sol-graze.png`, `sno-paddock.png`, `havre-paddock.png`
- `golf-ball.png`, `apple.png`, `carrot.png`

Närbilden vid matning och spelvyn före slaget använder de illustrerade ponnylagren, så att duken kan matcha referensbilderna. De befintliga Quaternius-hästarna finns kvar som 3D-reserv i `public/models/`. En 3D-artist behöver leverera en riggad ponny med rund mule, vit bläs, separata ögon, blinkningar, rörliga öron och käke, målad päls och hårkort om närbilden i 3D ska nå samma kvalitet som `design/matning.png`.

Sol (models/sol.glb) bygger på Quaternius Horse ovan. Swingworlds egna ändringar omfattar form, färger, mule, ögon, man och svans. Skelett och animationsdata är bevarade. Se work/sol-game/build.py.

## Bilderna på Kristallfronten, Ökenskytten, Trädgårdsförsvar 3D, Trädgårdskriget och Zombieträdgården

Bilderna i `public/assets/menu/` för de spelen är skärmbilder ur Swingworld självt, med spelets egna figurer.

## Barnlägenas bakgrunder

- `kids/robot/stage.webp` och `kids/crystal/stage.webp` skapades för Swingworld med OpenAI ImageGen den 29 december 2026. Bilderna visar en leksaksäng respektive en kristalldal. Spelmotorn ritar figurer, boll, sikte och gränssnitt.
- `kids/garden/stop-01.webp` är en WebP-version av Swingworlds Blender-rendering `r4e_dof3_preview.jpg` från SWI-167, skapad med `garden_plate_s1_r4e.py`.
