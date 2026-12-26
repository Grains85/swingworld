# Swingworld HQ

Ett Unreal-program som ritar golfbanorna när **Grafik: HQ** är valt i Rundinställningar. Regler, bollfysik, poäng och ProTee-kopplingen körs hela tiden i Swingworld (webbläsaren). HQ får veta var bollen och kameran är, och ritar.

Byggt och verifierat mot Unreal Engine 5.9 (macOS/Metal, 1920×1080).

## Kom igång

1. Installera Unreal Engine 5.9 (Epic Games Launcher). På Mac behövs även Xcode och Metal-kompilatorn (`xcodebuild -downloadComponent MetalToolchain`), på Windows Visual Studio med C++ för spel.
2. `npm run hq` hämtar Metal-kompilatorn om den saknas, bygger programmet, gör träd, gräs och material i `Content/SW` och startar Swingworld. Det bygger sedan om HQ varje gång något under `unreal/` ändras. (`npm run hq:setup` bygger en gång och slutar.)
3. Kör `npm start` för att starta hela Swingworld direkt i Unreal HQ-fönstret (utan extra webbläsarflik). Vill du i stället köra den snabba webbläsarvarianten utan Unreal, kör `npm run web` (eller `npm run start:web`).

På Mac startas HQ i fönsterläge (1920×1080) för stabil start under Metal. Första starten tar någon minut medan Unreal kompilerar shaders; du spelar i Default tills HQ är redo. **Esc** i HQ går tillbaka till Default, och rundan fortsätter.

`npm run hq:package` gör ett fristående program i `hq/`, som körs utan Unreal. Windows-versionen måste packas på Windows.

Loggar: `unreal/Saved/Setup/` (bygget) och `unreal/Saved/Logs/` (HQ när det körs).

### Skärmdumpar från kommandoraden

- `-HqShot=<sökväg.png>`: tar automatiskt en 1920×1080-skärmdump när hålet har laddat klart och renderat.
- `-HqView=approach`: placerar standardkameran i inspelsläge mot greenen i stället för från tee (användbart tillsammans med `-HqShot`).
- `-HqShotSplash` / `-HqShotMenu`: tar automatiskt en 1920×1080-skärmdump av start-splashen respektive huvudmenyn (tillsammans med `-HqShot`).

## Så hänger det ihop

| Fil | Gör |
| --- | --- |
| `src/core/hq.ts` | valet Default/HQ, startar och släpper HQ, skickar bilderna |
| `src/modes/fantasy/course/hq/hqHole.ts` | hålet som siffror: höjder, ytor, land utanför, varje träd |
| `server/hq.ts`, `server/hqSocket.ts` | hittar och startar programmet, kopplar ihop de två |
| `Source/SwingworldHQ/HqWorld.cpp` | bygger hålet, terräng, vegetation, broar, teedetaljer, flagga, löv och visar boll och kamera |
| `Source/SwingworldHQ/HqGame.cpp` | hela HUD:en (menyknapp, hålhuvud, vindkompass, minikarta, klubb-/slagdata, puttrutnät, scorekort) och bollens spår |
| `Scripts/build_content.py` | import och material (gräsklippränder, bunkerkanter, genomlysta löv, vatten, granit, trä) |
| `SourceAssets/` | underlaget, gjort av `scripts/hq/assets.mjs` ur webbspelets CC0-filer (Poly Haven) |

Test utan Unreal: `npm run test:hq`.

## Bättre träd

HQ använder först webbspelets träd. Lägg ett eget träd i `Content/SW/Own` med namnet `SM_oak_0` (eller `maple`, `birch`, `spruce`, `shrub`, `bush`; `_1`, `_2` … för fler varianter), så används det i stället, i samma höjd och på samma plats. `Content/` ligger inte i git: material från Fab får inte spridas i ett öppet repo.

## Finns inte i HQ ännu

- Spelarkaraktärer (avatarer) på banan.
- Marken är inte en Nanite-yta och saknar avståndsfält. Utan strålspårning i hårdvara (Mac) ger den därför mindre studsljus.
