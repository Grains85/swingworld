# Inspelad testdata

Filerna följer de fält och loggrader som CaddieJ har sett på riktig hårdvara:

- ProTee-rader från `LogFile-2026-09-16.txt` (READY, kamera-trigger, buffer image 1)
- GSPro `currentRound.dat` som UTF-8 JSON med `ShotID`, `BallSpeed`, `StartingPOS`, `activeShot.sd.path` och `TargetDirection`
- GSPro `Player.log`-raden `LaunchExt Vars` med bollfart, launchvinkel och sidvinkel direkt vid träff

Vänster- och högerslagen är geometriskt märkta: tidig bana åt vänster respektive höger om siktet. De är inspelade testfiler, inte en live-session från VX i den här körningen.
