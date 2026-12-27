// The Old Heath: a course of Swingworld's own. Its land began as map data (© OpenStreetMap contributors, ODbL 1.0; heights:
// Copernicus DEM via Open-Meteo) and every hole has then been turned round, bent, lengthened or shortened, re-bunkered
// and renamed. It is not a copy of any real golf course.

import type { GolfHoleSpec } from "../courseTypes";

export type RealCourseSourceMeta = {
  id: string;
  nameEn: string;
  nameSv: string;
  elevationSource: string;
  importedAt: string;
  holeCount: number;
  totalPar: number;
  totalDistanceM: number;
  bunkerCount: number;
  waterHazardCount: number;
  minElevationM: number;
};

export const OLD_HEATH_META: RealCourseSourceMeta = {
  "id": "old-heath",
  "nameEn": "Sakura Valley",
  "nameSv": "Körsbärsdalen",
  "elevationSource": "Open-Meteo Elevation API (Copernicus DEM)",
  "importedAt": "2026-12-23",
  "holeCount": 18,
  "totalPar": 72,
  "totalDistanceM": 6324,
  "bunkerCount": 95,
  "waterHazardCount": 12,
  "minElevationM": 0
};

export const OLD_HEATH_HOLES: GolfHoleSpec[] = [
  {
    "holeNumber": 1,
    "par": 4,
    "distanceM": 388,
    "nameSv": "Körsbärsallén",
    "nameEn": "Cherry Avenue",
    "tipSv": "Hål 1: par 4, 388 m, 7 bunkrar.",
    "tipEn": "Hole 1: par 4, 388 m, 7 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -386.9
    ],
    "greenRadius": 14.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        42,
        -193.4
      ],
      [
        0,
        -386.9
      ]
    ],
    "teeElevation": 16.5,
    "greenElevation": 4,
    "hillAmplitude": 9.8,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 15,
        "z": -183.5,
        "rx": 2.9,
        "rz": 2.7,
        "rot": 1.5
      },
      {
        "x": 21.6,
        "z": -175.4,
        "rx": 2.6,
        "rz": 2.2,
        "rot": -1.51
      },
      {
        "x": 22.1,
        "z": -195,
        "rx": 2.7,
        "rz": 2.5,
        "rot": -1.45
      },
      {
        "x": -16.8,
        "z": -295.4,
        "rx": 3.2,
        "rz": 3,
        "rot": 0.75
      },
      {
        "x": -22.2,
        "z": -337.5,
        "rx": 2.9,
        "rz": 2.7,
        "rot": 1.55
      },
      {
        "x": -16.4,
        "z": -183.4,
        "rx": 3.4,
        "rz": 2.7,
        "rot": 1.5
      },
      {
        "x": -44.5,
        "z": -405.2,
        "rx": 2.9,
        "rz": 2.7,
        "rot": -1.46
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 78.4,
        "z": -193.5,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -50.8,
        "z": -221.2,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 32.3,
        "z": -201.2,
        "height": 17,
        "kind": "pine",
        "role": "split-fairway"
      }
    ],
    "arch": {
      "zone": "heathland",
      "elevationStory": "ridge-drop",
      "openness": 0.62,
      "rockOutcropDensity": 0.3,
      "fescueProminence": 0.88,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "estate-stone-wall",
        "hero-sentinel-tree",
        "stone-wall-tee"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 2,
    "par": 3,
    "distanceM": 140,
    "nameSv": "Koi-dammen",
    "nameEn": "Koi Pond",
    "tipSv": "Hål 2: par 3, 140 m, 4 bunkrar.",
    "tipEn": "Hole 2: par 3, 140 m, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -140.2
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        0,
        -70.1
      ],
      [
        0,
        -140.2
      ]
    ],
    "teeElevation": 14.5,
    "greenElevation": 3.5,
    "hillAmplitude": 8.6,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -7.4,
        "z": -129.1,
        "rx": 2.8,
        "rz": 2.6,
        "rot": 0.19
      },
      {
        "x": 21,
        "z": -124.6,
        "rx": 7,
        "rz": 2.9,
        "rot": -0.87
      },
      {
        "x": -22,
        "z": -109.7,
        "rx": 12.6,
        "rz": 10.7,
        "rot": -0.4
      },
      {
        "x": -26.1,
        "z": -66.8,
        "rx": 2.9,
        "rz": 2.6,
        "rot": 1.16
      }
    ],
    "waterHazards": [
      {
        "x": 0,
        "z": -80,
        "rx": 40,
        "rz": 20,
        "rot": 0.08,
        "kind": "pond"
      }
    ],
    "mounds": [
      {
        "x": 53.9,
        "z": -70,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -53.9,
        "z": -93.3,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "valley-bowl",
      "openness": 0.78,
      "rockOutcropDensity": 0.48,
      "fescueProminence": 0.82,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "peninsula-water",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 3,
    "par": 4,
    "distanceM": 272,
    "nameSv": "Bambubäcken",
    "nameEn": "Bamboo Creek",
    "tipSv": "Hål 3: par 4, 272 m, 6 bunkrar.",
    "tipEn": "Hole 3: par 4, 272 m, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -270.3
    ],
    "greenRadius": 14.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -38,
        -140.6
      ],
      [
        0,
        -270.3
      ]
    ],
    "teeElevation": 3.8,
    "greenElevation": 14.8,
    "hillAmplitude": 9.5,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -12.7,
        "z": -190.4,
        "rx": 3.1,
        "rz": 2.8,
        "rot": 0.9
      },
      {
        "x": -7.7,
        "z": -247.2,
        "rx": 2.4,
        "rz": 2.2,
        "rot": -0.84
      },
      {
        "x": -19,
        "z": -151.4,
        "rx": 7.4,
        "rz": 3.5,
        "rot": 0.11
      },
      {
        "x": -16.7,
        "z": -74.6,
        "rx": 4.9,
        "rz": 3.2,
        "rot": 1.32
      },
      {
        "x": -25.2,
        "z": -190.2,
        "rx": 2.3,
        "rz": 2.2,
        "rot": -0.93
      },
      {
        "x": -33.4,
        "z": -153.7,
        "rx": 2.3,
        "rz": 2.1,
        "rot": -1.08
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 41.9,
        "z": -135.1,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -68.2,
        "z": -158.9,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.42,
      "rockOutcropDensity": 0.68,
      "fescueProminence": 0.84,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "green-terrace-wall",
        "boulder-hillside"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 4,
    "par": 4,
    "distanceM": 357,
    "nameSv": "Cypressåsen",
    "nameEn": "Cypress Ridge",
    "tipSv": "Hål 4: par 4, 357 m, 5 bunkrar.",
    "tipEn": "Hole 4: par 4, 357 m, 5 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -356.3
    ],
    "greenRadius": 14.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        38,
        -178.1
      ],
      [
        0,
        -356.3
      ]
    ],
    "teeElevation": 13,
    "greenElevation": 4.2,
    "hillAmplitude": 9.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -5.1,
        "z": -265,
        "rx": 2.8,
        "rz": 2.6,
        "rot": -1.27
      },
      {
        "x": 0.5,
        "z": -197.8,
        "rx": 4.6,
        "rz": 3,
        "rot": 1.23
      },
      {
        "x": 0.9,
        "z": -152.5,
        "rx": 3.5,
        "rz": 2.4,
        "rot": 1.07
      },
      {
        "x": 4.8,
        "z": -271.4,
        "rx": 3.5,
        "rz": 2.8,
        "rot": 1.45
      },
      {
        "x": 2.7,
        "z": -189.2,
        "rx": 4.3,
        "rz": 2.9,
        "rot": -0.54
      }
    ],
    "waterHazards": [
      {
        "x": 33.4,
        "z": -199.5,
        "rx": 44,
        "rz": 9,
        "rot": -0.18,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 44.8,
        "z": -178.1,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -62.9,
        "z": -201.3,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      33.4,
      -199.5
    ],
    "arch": {
      "zone": "open-meadow",
      "elevationStory": "valley-bowl",
      "openness": 0.76,
      "rockOutcropDensity": 0.25,
      "fescueProminence": 0.86,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "creek-bridge",
        "estate-stone-wall",
        "wildflower-fescue-bank"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 5,
    "par": 5,
    "distanceM": 442,
    "nameSv": "Lavendelslänten",
    "nameEn": "Lavender Slope",
    "tipSv": "Hål 5: par 5, 442 m, dogleg höger, 5 bunkrar.",
    "tipEn": "Hole 5: par 5, 442 m, dogleg right, 5 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -440.2
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -48,
        -193.7
      ],
      [
        -20,
        -325.7
      ],
      [
        0,
        -440.2
      ]
    ],
    "teeElevation": 17.5,
    "greenElevation": 4.5,
    "hillAmplitude": 10.4,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -2.6,
        "z": -343,
        "rx": 10,
        "rz": 9.9,
        "rot": -0.41
      },
      {
        "x": 5.8,
        "z": -93.6,
        "rx": 2.8,
        "rz": 2.5,
        "rot": 0.3
      },
      {
        "x": 12.1,
        "z": -397.5,
        "rx": 3.1,
        "rz": 2.8,
        "rot": 1.12
      },
      {
        "x": 1.7,
        "z": -164.8,
        "rx": 3,
        "rz": 2.8,
        "rot": 0.38
      },
      {
        "x": -13.6,
        "z": -456.9,
        "rx": 3,
        "rz": 2.7,
        "rot": -0.94
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 34.3,
        "z": -220.1,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -73.8,
        "z": -243.4,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": -32.5,
        "z": -210.1,
        "height": 18,
        "kind": "pine",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "heathland",
      "elevationStory": "ridge-drop",
      "openness": 0.8,
      "rockOutcropDensity": 0.35,
      "fescueProminence": 0.9,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "hero-sentinel-tree",
        "estate-stone-wall",
        "split-rail-fence"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 6,
    "par": 4,
    "distanceM": 381,
    "nameSv": "Röda Bron",
    "nameEn": "Crimson Bridge",
    "tipSv": "Hål 6: par 4, 381 m, dogleg höger, 4 bunkrar.",
    "tipEn": "Hole 6: par 4, 381 m, dogleg right, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -379.9
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        44,
        -197.5
      ],
      [
        0,
        -379.9
      ]
    ],
    "teeElevation": 4,
    "greenElevation": 15.2,
    "hillAmplitude": 9.8,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -0.3,
        "z": -317.3,
        "rx": 3.1,
        "rz": 2.8,
        "rot": 1.47
      },
      {
        "x": 7.1,
        "z": -294.7,
        "rx": 2.6,
        "rz": 2.4,
        "rot": 0.78
      },
      {
        "x": 20,
        "z": -91.9,
        "rx": 2.9,
        "rz": 2.6,
        "rot": -0.79
      },
      {
        "x": 21.5,
        "z": -175.1,
        "rx": 10,
        "rz": 5,
        "rot": -0.5
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 36.8,
        "z": -189.9,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -70.8,
        "z": -213.2,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.4,
      "rockOutcropDensity": 0.72,
      "fescueProminence": 0.8,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "green-terrace-wall",
        "stone-wall-tee"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 7,
    "par": 4,
    "distanceM": 353,
    "nameSv": "Stenlyktan",
    "nameEn": "Stone Lantern",
    "tipSv": "Hål 7: par 4, 353 m, 8 bunkrar.",
    "tipEn": "Hole 7: par 4, 353 m, 8 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -351.9
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -40,
        -175.9
      ],
      [
        0,
        -351.9
      ]
    ],
    "teeElevation": 15.5,
    "greenElevation": 4.2,
    "hillAmplitude": 9.4,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 9.7,
        "z": -320.6,
        "rx": 2.8,
        "rz": 2.6,
        "rot": -0.34
      },
      {
        "x": 14.6,
        "z": -345,
        "rx": 2.3,
        "rz": 2.1,
        "rot": -0.52
      },
      {
        "x": 10.5,
        "z": -216.7,
        "rx": 2.3,
        "rz": 2.1,
        "rot": -1.1
      },
      {
        "x": 10.4,
        "z": -219.4,
        "rx": 2.3,
        "rz": 2.1,
        "rot": 0.5
      },
      {
        "x": 25.7,
        "z": 11.4,
        "rx": 2.3,
        "rz": 2.1,
        "rot": -1.52
      },
      {
        "x": 34.8,
        "z": 4.9,
        "rx": 2.9,
        "rz": 2.7,
        "rot": -1.5
      },
      {
        "x": 26.9,
        "z": -126.2,
        "rx": 2.7,
        "rz": 2.5,
        "rot": 0.41
      },
      {
        "x": 31.9,
        "z": -94.7,
        "rx": 10.2,
        "rz": 5.1,
        "rot": -0.97
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 43.5,
        "z": -176,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -64.1,
        "z": -199.2,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": -32.8,
        "z": -190,
        "height": 17,
        "kind": "birch",
        "role": "split-fairway"
      }
    ],
    "arch": {
      "zone": "forest-valley",
      "elevationStory": "terraced-step",
      "openness": 0.44,
      "rockOutcropDensity": 0.35,
      "fescueProminence": 0.76,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "hero-sentinel-tree",
        "terraced-tees",
        "estate-stone-wall"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 8,
    "par": 4,
    "distanceM": 363,
    "nameSv": "Spegelviken",
    "nameEn": "Mirror Cove",
    "tipSv": "Hål 8: par 4, 363 m, dogleg höger, vatten i spel, 2 bunkrar.",
    "tipEn": "Hole 8: par 4, 363 m, dogleg right, water in play, 2 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -361.4
    ],
    "greenRadius": 12.8,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        36,
        -187.9
      ],
      [
        0,
        -361.4
      ]
    ],
    "teeElevation": 13.5,
    "greenElevation": 4,
    "hillAmplitude": 9,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 26.3,
        "z": -46.4,
        "rx": 2.7,
        "rz": 2.1,
        "rot": -0.56
      },
      {
        "x": 23.8,
        "z": -105.1,
        "rx": 4.5,
        "rz": 3,
        "rot": 1.45
      }
    ],
    "waterHazards": [
      {
        "x": 52.6,
        "z": -376.9,
        "rx": 30.1,
        "rz": 8.4,
        "rot": -1.16,
        "kind": "stream"
      },
      {
        "x": 71.3,
        "z": -332.9,
        "rx": 29.1,
        "rz": 7,
        "rot": 0.73,
        "kind": "stream"
      },
      {
        "x": 27,
        "z": -231.5,
        "rx": 46,
        "rz": 9,
        "rot": 0.2,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 36.6,
        "z": -180.6,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -67.5,
        "z": -203.1,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      27,
      -231.5
    ],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "valley-bowl",
      "openness": 0.74,
      "rockOutcropDensity": 0.3,
      "fescueProminence": 0.82,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "creek-bridge",
        "timber-boardwalk",
        "wildflower-fescue-bank"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 9,
    "par": 4,
    "distanceM": 359,
    "nameSv": "Tempelterrassen",
    "nameEn": "Temple Terrace",
    "tipSv": "Hål 9: par 4, 359 m, vatten i spel, 1 bunker.",
    "tipEn": "Hole 9: par 4, 359 m, water in play, 1 bunker.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -358.2
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -40,
        -186.3
      ],
      [
        0,
        -358.2
      ]
    ],
    "teeElevation": 4.2,
    "greenElevation": 14.8,
    "hillAmplitude": 9.8,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -18.3,
        "z": -2.2,
        "rx": 3.1,
        "rz": 2.8,
        "rot": 1.47
      }
    ],
    "waterHazards": [
      {
        "x": -42.4,
        "z": -113.7,
        "rx": 6.7,
        "rz": 4.3,
        "rot": -0.42,
        "kind": "stream"
      },
      {
        "x": -19.3,
        "z": -111.1,
        "rx": 14.9,
        "rz": 6.6,
        "rot": 0.85,
        "kind": "pond"
      },
      {
        "x": 6.5,
        "z": -60.2,
        "rx": 30.1,
        "rz": 10,
        "rot": 1.19,
        "kind": "stream"
      },
      {
        "x": 61.2,
        "z": -42.2,
        "rx": 29.1,
        "rz": 8.3,
        "rot": -0.05,
        "kind": "stream"
      },
      {
        "x": 77.6,
        "z": -96.4,
        "rx": 41.1,
        "rz": 19.4,
        "rot": -1.38,
        "kind": "pond"
      },
      {
        "x": -27.7,
        "z": -129.2,
        "rx": 44,
        "rz": 9,
        "rot": -0.15,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -431,
        "radius": 64,
        "height": 11.2
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      -27.7,
      -129.2
    ],
    "arch": {
      "zone": "heathland",
      "elevationStory": "amphitheater-climb",
      "openness": 0.72,
      "rockOutcropDensity": 0.4,
      "fescueProminence": 0.84,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "clubhouse-lodge",
        "creek-bridge",
        "flagstone-walkway",
        "estate-stone-wall"
      ],
      "clubhouseSide": "right",
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 10,
    "par": 4,
    "distanceM": 302,
    "nameSv": "Vårvinden",
    "nameEn": "Spring Breeze",
    "tipSv": "Hål 10: par 4, 302 m, dogleg vänster, vatten i spel.",
    "tipEn": "Hole 10: par 4, 302 m, dogleg left, water in play.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -300.2
    ],
    "greenRadius": 15.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        42,
        -162.1
      ],
      [
        0,
        -300.2
      ]
    ],
    "teeElevation": 16,
    "greenElevation": 3.8,
    "hillAmplitude": 9.4,
    "waterLevel": -0.8,
    "bunkers": [],
    "waterHazards": [
      {
        "x": 77.6,
        "z": -222.3,
        "rx": 14.9,
        "rz": 5.6,
        "rot": 0.84,
        "kind": "pond"
      },
      {
        "x": 47.1,
        "z": -264.8,
        "rx": 30.1,
        "rz": 8.4,
        "rot": 1.18,
        "kind": "stream"
      },
      {
        "x": -2.4,
        "z": -279.6,
        "rx": 29.1,
        "rz": 7,
        "rot": -0.06,
        "kind": "stream"
      },
      {
        "x": -6.1,
        "z": -233.8,
        "rx": 41.1,
        "rz": 16.3,
        "rot": -1.39,
        "kind": "pond"
      },
      {
        "x": 25.4,
        "z": -216.7,
        "rx": 44,
        "rz": 9,
        "rot": 0.16,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 68.4,
        "z": -159.7,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -36.8,
        "z": -182.2,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      25.4,
      -216.7
    ],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "ridge-drop",
      "openness": 0.76,
      "rockOutcropDensity": 0.3,
      "fescueProminence": 0.8,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "creek-bridge",
        "peninsula-water",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 11,
    "par": 4,
    "distanceM": 406,
    "nameSv": "Ginkgodungen",
    "nameEn": "Ginkgo Grove",
    "tipSv": "Hål 11: par 4, 406 m, vatten i spel, 7 bunkrar.",
    "tipEn": "Hole 11: par 4, 406 m, water in play, 7 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -406.1
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -44,
        -235.5
      ],
      [
        0,
        -406.1
      ]
    ],
    "teeElevation": 6.5,
    "greenElevation": 14.2,
    "hillAmplitude": 9.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 18.8,
        "z": -368.9,
        "rx": 5.4,
        "rz": 2.6,
        "rot": -1.03
      },
      {
        "x": -4.8,
        "z": -139.8,
        "rx": 3,
        "rz": 3,
        "rot": 1.31
      },
      {
        "x": 22.4,
        "z": -333.4,
        "rx": 3.3,
        "rz": 2.5,
        "rot": -0.69
      },
      {
        "x": 19,
        "z": -401.6,
        "rx": 7,
        "rz": 3.5,
        "rot": -0.9
      },
      {
        "x": 34.3,
        "z": -265.4,
        "rx": 5.3,
        "rz": 3.6,
        "rot": 1.31
      },
      {
        "x": -12.5,
        "z": -204.3,
        "rx": 2.8,
        "rz": 2.6,
        "rot": 1.45
      },
      {
        "x": -28,
        "z": -375.4,
        "rx": 3,
        "rz": 2.8,
        "rot": 1.44
      }
    ],
    "waterHazards": [
      {
        "x": 9.8,
        "z": 22.5,
        "rx": 29.1,
        "rz": 8.7,
        "rot": 0.6,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 72.5,
        "z": -283.9,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -58.4,
        "z": -311.7,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "rolling-crest",
      "openness": 0.42,
      "rockOutcropDensity": 0.66,
      "fescueProminence": 0.84,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "boulder-hillside",
        "estate-stone-wall"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 12,
    "par": 4,
    "distanceM": 391,
    "nameSv": "Mossklippan",
    "nameEn": "Mossy Crag",
    "tipSv": "Hål 12: par 4, 391 m, dogleg höger, 7 bunkrar.",
    "tipEn": "Hole 12: par 4, 391 m, dogleg right, 7 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -389.2
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        46,
        -194.6
      ],
      [
        0,
        -389.2
      ]
    ],
    "teeElevation": 17.2,
    "greenElevation": 4,
    "hillAmplitude": 10.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -29.3,
        "z": -259.1,
        "rx": 2.7,
        "rz": 2.4,
        "rot": -0.16
      },
      {
        "x": -27.5,
        "z": -288.6,
        "rx": 2.8,
        "rz": 2.6,
        "rot": -0.38
      },
      {
        "x": 19,
        "z": -368.8,
        "rx": 11.9,
        "rz": 5.9,
        "rot": -1.1
      },
      {
        "x": 8.2,
        "z": -148.8,
        "rx": 2.6,
        "rz": 2.5,
        "rot": 0
      },
      {
        "x": 21.8,
        "z": -59.6,
        "rx": 2.3,
        "rz": 2.2,
        "rot": -1.31
      },
      {
        "x": 22.5,
        "z": -317.5,
        "rx": 3,
        "rz": 2.8,
        "rot": 0.29
      },
      {
        "x": 27.3,
        "z": -44,
        "rx": 2.5,
        "rz": 2.3,
        "rot": -1.35
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 45.6,
        "z": -194.5,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -78.1,
        "z": -221.3,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 34,
        "z": -194.6,
        "height": 18,
        "kind": "pine",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "heathland",
      "elevationStory": "ridge-drop",
      "openness": 0.62,
      "rockOutcropDensity": 0.32,
      "fescueProminence": 0.88,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "hero-sentinel-tree",
        "stone-wall-tee",
        "split-rail-fence"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 13,
    "par": 4,
    "distanceM": 455,
    "nameSv": "Blomsterdalen",
    "nameEn": "Blossom Valley",
    "tipSv": "Hål 13: par 4, 455 m, 7 bunkrar.",
    "tipEn": "Hole 13: par 4, 455 m, 7 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -454.6
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -46,
        -254.6
      ],
      [
        0,
        -454.6
      ]
    ],
    "teeElevation": 3.8,
    "greenElevation": 16,
    "hillAmplitude": 10.6,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -17,
        "z": -442.5,
        "rx": 2.8,
        "rz": 2.6,
        "rot": 0.88
      },
      {
        "x": 18.4,
        "z": 1.3,
        "rx": 3,
        "rz": 2.7,
        "rot": -0.33
      },
      {
        "x": 22.9,
        "z": -46.6,
        "rx": 2.3,
        "rz": 2.1,
        "rot": 0.27
      },
      {
        "x": 20.8,
        "z": -456,
        "rx": 5.4,
        "rz": 3.7,
        "rot": 0.68
      },
      {
        "x": -9.5,
        "z": -229.4,
        "rx": 2.5,
        "rz": 2.3,
        "rot": -1.56
      },
      {
        "x": 25.8,
        "z": -63.9,
        "rx": 2.3,
        "rz": 2.2,
        "rot": 0.36
      },
      {
        "x": -12.8,
        "z": -285.8,
        "rx": 3,
        "rz": 2.7,
        "rot": -1.13
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 71.4,
        "z": -311,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -53.5,
        "z": -337.7,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.4,
      "rockOutcropDensity": 0.74,
      "fescueProminence": 0.82,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "green-terrace-wall",
        "estate-stone-wall"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 14,
    "par": 5,
    "distanceM": 448,
    "nameSv": "Dimdalen",
    "nameEn": "Misty Glen",
    "tipSv": "Hål 14: par 5, 448 m, 9 bunkrar.",
    "tipEn": "Hole 14: par 5, 448 m, 9 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -448
    ],
    "greenRadius": 14.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        50,
        -206.1
      ],
      [
        22,
        -340.5
      ],
      [
        0,
        -448
      ]
    ],
    "teeElevation": 16.8,
    "greenElevation": 4.5,
    "hillAmplitude": 10,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 6.3,
        "z": -161.2,
        "rx": 2.5,
        "rz": 2.3,
        "rot": -1.49
      },
      {
        "x": 15.5,
        "z": -379.9,
        "rx": 2.9,
        "rz": 2.6,
        "rot": -1.24
      },
      {
        "x": -1.3,
        "z": -217.9,
        "rx": 2.2,
        "rz": 2.2,
        "rot": 1.39
      },
      {
        "x": -6.7,
        "z": -237.3,
        "rx": 3.1,
        "rz": 2.8,
        "rot": 1.53
      },
      {
        "x": -8.2,
        "z": -190.2,
        "rx": 4.4,
        "rz": 2.2,
        "rot": -0.11
      },
      {
        "x": 21,
        "z": -36.3,
        "rx": 2.4,
        "rz": 2.2,
        "rot": 0.66
      },
      {
        "x": -8.4,
        "z": -208.3,
        "rx": 2.9,
        "rz": 2.7,
        "rot": -0.54
      },
      {
        "x": 19.3,
        "z": -444.8,
        "rx": 3.5,
        "rz": 3,
        "rot": 0.26
      },
      {
        "x": 24,
        "z": -432.8,
        "rx": 3,
        "rz": 2.5,
        "rot": -1.3
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 60.7,
        "z": -300.6,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -44.6,
        "z": -323.1,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 38.6,
        "z": -232.2,
        "height": 18,
        "kind": "pine",
        "role": "split-fairway"
      }
    ],
    "arch": {
      "zone": "open-meadow",
      "elevationStory": "terraced-step",
      "openness": 0.78,
      "rockOutcropDensity": 0.3,
      "fescueProminence": 0.86,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "hero-sentinel-tree",
        "wildflower-fescue-bank",
        "terraced-tees"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 15,
    "par": 4,
    "distanceM": 406,
    "nameSv": "Näckrosdammen",
    "nameEn": "Lotus Pond",
    "tipSv": "Hål 15: par 4, 406 m, 7 bunkrar.",
    "tipEn": "Hole 15: par 4, 406 m, 7 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -404.8
    ],
    "greenRadius": 14.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -44,
        -210.5
      ],
      [
        0,
        -404.8
      ]
    ],
    "teeElevation": 14,
    "greenElevation": 3.8,
    "hillAmplitude": 9.6,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 9.9,
        "z": -266.1,
        "rx": 3,
        "rz": 2.8,
        "rot": 1.38
      },
      {
        "x": 8.5,
        "z": -191.5,
        "rx": 3.5,
        "rz": 2.1,
        "rot": -0.15
      },
      {
        "x": -0.8,
        "z": -269.6,
        "rx": 2.5,
        "rz": 2.3,
        "rot": 0.92
      },
      {
        "x": -3.9,
        "z": -244.9,
        "rx": 2.4,
        "rz": 2.3,
        "rot": -0.97
      },
      {
        "x": -11,
        "z": -260.3,
        "rx": 2.7,
        "rz": 2.5,
        "rot": 1.4
      },
      {
        "x": 57.7,
        "z": -268.6,
        "rx": 2.5,
        "rz": 2.3,
        "rot": 1.14
      },
      {
        "x": 57.5,
        "z": -118,
        "rx": 3,
        "rz": 2.8,
        "rot": -1.32
      }
    ],
    "waterHazards": [
      {
        "x": -38.4,
        "z": -235.1,
        "rx": 46,
        "rz": 10,
        "rot": -0.22,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 74.7,
        "z": -202.3,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -49.7,
        "z": -229.1,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      -38.4,
      -235.1
    ],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "valley-bowl",
      "openness": 0.74,
      "rockOutcropDensity": 0.35,
      "fescueProminence": 0.82,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "creek-bridge",
        "timber-boardwalk",
        "estate-stone-wall"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 16,
    "par": 4,
    "distanceM": 378,
    "nameSv": "Stilla Bäcken",
    "nameEn": "Still Brook",
    "tipSv": "Hål 16: par 4, 378 m, dogleg vänster, 4 bunkrar.",
    "tipEn": "Hole 16: par 4, 378 m, dogleg left, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -369.1
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        54,
        -228.8
      ],
      [
        0,
        -369.1
      ]
    ],
    "teeElevation": 17.5,
    "greenElevation": 4.2,
    "hillAmplitude": 10.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -8.6,
        "z": -337.4,
        "rx": 3,
        "rz": 2.2,
        "rot": 0.06
      },
      {
        "x": 32.8,
        "z": -366,
        "rx": 2.9,
        "rz": 2.6,
        "rot": 0.99
      },
      {
        "x": -12.9,
        "z": -293.5,
        "rx": 3.1,
        "rz": 2.8,
        "rot": 0.9
      },
      {
        "x": 63.4,
        "z": -302.8,
        "rx": 5.7,
        "rz": 2.4,
        "rot": -0.37
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 99.1,
        "z": -276.5,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -27.7,
        "z": -304.3,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 37.3,
        "z": -217.6,
        "height": 18,
        "kind": "birch",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "forest-valley",
      "elevationStory": "ridge-drop",
      "openness": 0.42,
      "rockOutcropDensity": 0.55,
      "fescueProminence": 0.8,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "hero-sentinel-tree",
        "stone-wall-tee"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 17,
    "par": 3,
    "distanceM": 185,
    "nameSv": "Bergsutsikten",
    "nameEn": "Mountain Overlook",
    "tipSv": "Hål 17: par 3, 185 m, 3 bunkrar.",
    "tipEn": "Hole 17: par 3, 185 m, 3 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -185.1
    ],
    "greenRadius": 14.5,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        0,
        -92.55
      ],
      [
        0,
        -185.1
      ]
    ],
    "teeElevation": 15.8,
    "greenElevation": 3.6,
    "hillAmplitude": 9.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 4.8,
        "z": -150.3,
        "rx": 2.4,
        "rz": 2.2,
        "rot": -1.48
      },
      {
        "x": -25.9,
        "z": -132.9,
        "rx": 2.4,
        "rz": 2.3,
        "rot": 0.22
      },
      {
        "x": -52.5,
        "z": -62.5,
        "rx": 3.8,
        "rz": 2.8,
        "rot": -0.42
      }
    ],
    "waterHazards": [
      {
        "x": 0,
        "z": -108,
        "rx": 44,
        "rz": 22,
        "rot": 0,
        "kind": "pond"
      }
    ],
    "mounds": [
      {
        "x": 62.1,
        "z": -92.6,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -62.1,
        "z": -119.3,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "terraced-step",
      "openness": 0.68,
      "rockOutcropDensity": 0.7,
      "fescueProminence": 0.84,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "granite-outcrops",
        "rocky-creek-ravine",
        "peninsula-water"
      ],
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  },
  {
    "holeNumber": 18,
    "par": 4,
    "distanceM": 298,
    "nameSv": "Paviljongen",
    "nameEn": "The Pavilion",
    "tipSv": "Hål 18: par 4, 298 m, dogleg vänster, 9 bunkrar.",
    "tipEn": "Hole 18: par 4, 298 m, dogleg left, 9 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -296.1
    ],
    "greenRadius": 17,
    "fairwayWidth": 34,
    "waypoints": [
      [
        0,
        0
      ],
      [
        42,
        -154
      ],
      [
        0,
        -296.1
      ]
    ],
    "teeElevation": 4,
    "greenElevation": 15.8,
    "hillAmplitude": 10.4,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 21.8,
        "z": -153.1,
        "rx": 5,
        "rz": 2.8,
        "rot": -0.26
      },
      {
        "x": 8.3,
        "z": -150.7,
        "rx": 3.2,
        "rz": 3.2,
        "rot": 0.57
      },
      {
        "x": 25.4,
        "z": -255.3,
        "rx": 4.4,
        "rz": 2.4,
        "rot": -0.55
      },
      {
        "x": 23.3,
        "z": -281.5,
        "rx": 2.7,
        "rz": 2.5,
        "rot": -0.42
      },
      {
        "x": 42.8,
        "z": -196.2,
        "rx": 7.9,
        "rz": 2.6,
        "rot": -0.74
      },
      {
        "x": -22.6,
        "z": -42.4,
        "rx": 3.1,
        "rz": 2.8,
        "rot": -1.31
      },
      {
        "x": -14.3,
        "z": -137.8,
        "rx": 3,
        "rz": 2.8,
        "rot": 0.9
      },
      {
        "x": -29.7,
        "z": -230.5,
        "rx": 3,
        "rz": 2.8,
        "rot": -1.49
      },
      {
        "x": -35.3,
        "z": -240.7,
        "rx": 2.6,
        "rz": 2.2,
        "rot": -1.37
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 72.3,
        "z": -148.1,
        "radius": 42,
        "height": 6.5
      },
      {
        "x": -36.1,
        "z": -171.3,
        "radius": 44,
        "height": 7
      }
    ],
    "features": [],
    "arch": {
      "zone": "heathland",
      "elevationStory": "amphitheater-climb",
      "openness": 0.76,
      "rockOutcropDensity": 0.45,
      "fescueProminence": 0.86,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "natural-bank",
      "signatureFeatures": [
        "clubhouse-lodge",
        "flagstone-walkway",
        "green-terrace-wall",
        "estate-stone-wall"
      ],
      "clubhouseSide": "behind-green",
      "mountainBackdrop": 0.88,
      "autumnAccent": 0.35
    }
  }
];
