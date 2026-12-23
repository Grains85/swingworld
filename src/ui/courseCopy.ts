// Selling copy for the Select Course screen: one line that sells the course and a short pitch
// that says what it is like to play. Everything named here exists in the course as built.

export type CourseCopy = { pitchSv: string; pitchEn: string; sv: string; en: string };

export const COURSE_COPY: Record<string, CourseCopy> = {
  "pebble-beach": {
    pitchSv: "Slå ut över Stilla havet",
    pitchEn: "Tee off above the Pacific",
    sv: "Världens mest berömda kustbana, hål för hål efter verklig kartdata. Klipphålen 4–10 hänger över Carmel Bay, sjuan är bara 98 meter rakt ut mot havet – och 148 bunkrar väntar på den som siktar fel.",
    en: "The world's most famous seaside course, hole by hole from real map data. The cliff holes 4–10 hang over Carmel Bay, the 7th is just 98 metres straight at the ocean – and 148 bunkers wait for anything off line.",
  },
  "st-andrews": {
    pitchSv: "Golfens hemvist – utan ett enda träd",
    pitchEn: "The Home of Golf – not a tree in sight",
    sv: "Old Course så som den ligger i Skottland: vidöppna linksfairways, 147 djupa pot-bunkrar och jättelika dubbelgreener. Öppna över Swilcan Burn med klubbhuset i fonden och ta dig an Road Hole på sjuttonde.",
    en: "The Old Course as it lies in Scotland: wide-open links fairways, 147 deep pot bunkers and enormous double greens. Open across the Swilcan Burn with the clubhouse behind the green, and take on the Road Hole at the 17th.",
  },
  "autumn-ridge": {
    pitchSv: "Nordisk höst i lågt solljus",
    pitchEn: "Nordic autumn in low sunlight",
    sv: "Fotorealistisk parkbana i brinnande höstfärger. Slå ut från höjden över en spegelblank sjö, mellan ek, lönn och björk, mot greener inbäddade i granskog – med gyllene ruff för den som missar fairway.",
    en: "A photoreal parkland course in blazing autumn colour. Tee off from the ridge over a mirror-still lake, between oak, maple and birch, to greens tucked into spruce forest – with golden rough for anyone who misses the fairway.",
  },
  "galekin-minecraft": {
    pitchSv: "Ett helt kungarike som golfbana",
    pitchEn: "A whole kingdom as a golf course",
    sv: "Minecraft-kartan Kingdom of Galekin förvandlad till 18 mästerskapshål: slå förbi borgen, över stenbron, runt fyren och ökentemplet, till oasens ögreen och Netherportalen. Byt utseende när du vill – Block, Sommar, Höst eller Tecknat.",
    en: "The Minecraft map Kingdom of Galekin turned into 18 championship holes: play past the keep, over the stone bridge, round the lighthouse and the desert temple, to the oasis island green and the Nether Portal. Switch the look whenever you like – Block, Summer, Autumn or Cartoon.",
  },
  "robot-golf": {
    pitchSv: "Träffa en robot – se den explodera",
    pitchEn: "Hit a robot – watch it blow",
    sv: "Fabriksgolf där springande robotar smäller i bitar när du träffar dem. Rullband skjuter bollen framåt, batterier ger bonus – och Robottåget väntar i Range-läget.",
    en: "Factory golf where running robots burst to pieces when you hit them. Conveyor belts fling the ball forward, batteries pay a bonus – and the Robot Train waits in Range mode.",
  },
  "horse-golf": {
    pitchSv: "Golf i hagen bland travande hästar",
    pitchEn: "Golf in the paddock among trotting horses",
    sv: "Svensk sommaräng med röda stall, hästar som travar förbi och ridhinder att slå över. Plocka guldäpplen på vägen mot green – banan för alla som älskar ponnyer.",
    en: "A Swedish summer meadow with red stables, horses trotting past and riding fences to clear. Collect golden apples on the way to the green – the course for everyone who loves ponies.",
  },
  "minecraft-golf": {
    pitchSv: "Slimeblock, TNT och Netherportal",
    pitchEn: "Slime blocks, TNT and a Nether Portal",
    sv: "Kantig blockvärld där slimeplattor studsar bollen, TNT skjuter den vidare och byar kantar fairway. Sista utmaningen: Netherportalen.",
    en: "A crisp block world where slime pads bounce the ball, TNT blasts it onwards and villages line the fairway. The final challenge: the Nether Portal.",
  },
  "pvz-golf": {
    pitchSv: "Försvara gräsmattan – med en golfklubba",
    pitchEn: "Defend the lawn – with a golf club",
    sv: "Rutig villaträdgård full av solrosor, ärtskyttar och valnötter. Fåniga zombier vaggar över fairway – fäll dem på vägen mot hål.",
    en: "A chequered suburban lawn full of sunflowers, peashooters and wall-nuts. Goofy zombies shuffle across the fairway – knock them over on your way to the hole.",
  },
  "magic-golf": {
    pitchSv: "Sagogolf under slottet på kullen",
    pitchEn: "Storybook golf beneath a hilltop castle",
    sv: "Frodiga sagofairways nedanför ett slott på kullen. Studssvampar skickar bollen högt i luften och regnbågsboostar bär den hela vägen fram – en perfekt första bana för de minsta.",
    en: "Lush fairytale fairways below a castle on the hill. Bounce mushrooms send the ball sky-high and rainbow boosts carry it all the way – a perfect first course for the youngest.",
  },
  "dino-safari": {
    pitchSv: "Golf vid foten av en rykande vulkan",
    pitchEn: "Golf at the foot of a smoking volcano",
    sv: "Tropisk djungelbana bland palmer och vattenfall. Slå förbi dinoägg medan vulkanen ryker i fonden – ju högre bollen flyger, desto större äventyr.",
    en: "A tropical jungle course among palms and waterfalls. Play past dino eggs while the volcano smokes on the horizon – the higher the ball flies, the bigger the adventure.",
  },
  "pirate-island": {
    pitchSv: "Studsa bollen över lagunen",
    pitchEn: "Skip the ball across the lagoon",
    sv: "Karibisk ögolf där bollen studsar på vattnet som en kanonkula. Sikta över turkosa laguner, spräng krutdurkar och slå förbi piratgaljonen.",
    en: "Caribbean island golf where the ball skips on water like a cannonball. Aim across turquoise lagoons, set off powder kegs and play past the pirate galleon.",
  },
  "space-hop": {
    pitchSv: "Golf på månen – bollen svävar i evigheter",
    pitchEn: "Golf on the moon – the ball hangs for ages",
    sv: "Mångravitation är förvald (0,45 g, ändras i rundinställningarna): varje slag hänger kvar länge över kratrarna. Sikta genom warpringar mot månkratergreener med Saturnus vid horisonten.",
    en: "Moon gravity is pre-selected (0.45 g, change it in the round settings): every shot floats on and on above the craters. Aim through warp rings to lunar crater greens with Saturn on the horizon.",
  },
  "candy-land": {
    pitchSv: "En bana gjord av godis",
    pitchEn: "A course made of sweets",
    sv: "Blommande ängar under gräddtoppar. Spräck piñator, åk godisramper och studsa mellan gelébumprar på väg mot green.",
    en: "Blossoming meadows under whipped-cream peaks. Burst piñatas, ride candy ramps and bounce between gummy bumpers on the way to the green.",
  },
};
