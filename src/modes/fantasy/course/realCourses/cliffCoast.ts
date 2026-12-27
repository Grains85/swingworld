// Clifftop Coast: a course of Swingworld's own. Its land began as map data (© OpenStreetMap contributors, ODbL 1.0; heights:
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

export const CLIFF_COAST_META: RealCourseSourceMeta = {
  "id": "cliff-coast",
  "nameEn": "Clifftop Coast",
  "nameSv": "Klippkusten",
  "elevationSource": "Open-Meteo Elevation API (Copernicus DEM)",
  "importedAt": "2026-12-23",
  "holeCount": 18,
  "totalPar": 72,
  "totalDistanceM": 6776,
  "bunkerCount": 91,
  "waterHazardCount": 9,
  "minElevationM": 0
};

export const CLIFF_COAST_HOLES: GolfHoleSpec[] = [
  {
    "holeNumber": 1,
    "par": 4,
    "distanceM": 461,
    "nameSv": "Dyningen",
    "nameEn": "The Swell",
    "tipSv": "Hål 1: par 4, 461 m, dogleg vänster, nedför från tee, havet till vänster, 5 bunkrar.",
    "tipEn": "Hole 1: par 4, 461 m, dogleg left, downhill from the tee, the sea on the left, 5 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -450.7
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        52,
        -252.4
      ],
      [
        0,
        -450.7
      ]
    ],
    "teeElevation": 21.5,
    "greenElevation": 4.5,
    "hillAmplitude": 11.5,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -1.2,
        "z": -467,
        "rx": 11.6,
        "rz": 11.4,
        "rot": -0.11
      },
      {
        "x": 20.5,
        "z": -446.3,
        "rx": 8.3,
        "rz": 5.3,
        "rot": -1.22
      },
      {
        "x": 56.3,
        "z": -323.7,
        "rx": 6.4,
        "rz": 5.6,
        "rot": -0.62
      },
      {
        "x": -19.6,
        "z": -29.5,
        "rx": 10.6,
        "rz": 7.3,
        "rot": 0.33
      },
      {
        "x": -18.5,
        "z": -34.8,
        "rx": 6,
        "rz": 4.1,
        "rot": 0.18
      }
    ],
    "waterHazards": [
      {
        "x": -61.5,
        "z": -247.9,
        "rx": 38,
        "rz": 261.4,
        "rot": 0,
        "kind": "bay"
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 34.6,
        "z": -235.7,
        "height": 18,
        "kind": "cypress",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "coastal-cliff",
      "elevationStory": "ridge-drop",
      "openness": 0.82,
      "rockOutcropDensity": 0.78,
      "fescueProminence": 0.62,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "stone-wall-tee",
        "hero-sentinel-tree"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 2,
    "par": 4,
    "distanceM": 391,
    "nameSv": "Måsklippan",
    "nameEn": "Gull Rock",
    "tipSv": "Hål 2: par 4, 391 m, uppför till green, 3 bunkrar.",
    "tipEn": "Hole 2: par 4, 391 m, uphill to the green, 3 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -390.7
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 38,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -42,
        -179.7
      ],
      [
        -18,
        -296.9
      ],
      [
        0,
        -390.7
      ]
    ],
    "teeElevation": 3.5,
    "greenElevation": 19.5,
    "hillAmplitude": 11,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -10.7,
        "z": -377.2,
        "rx": 10.6,
        "rz": 6.2,
        "rot": 0.83
      },
      {
        "x": -11,
        "z": -404.4,
        "rx": 4.3,
        "rz": 2.4,
        "rot": -0.78
      },
      {
        "x": 21.4,
        "z": -10.1,
        "rx": 8.8,
        "rz": 5.6,
        "rot": -0.4
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 0,
        "z": -466.2,
        "radius": 64,
        "height": 10.4
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.42,
      "rockOutcropDensity": 0.82,
      "fescueProminence": 0.55,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "green-terrace-wall",
        "boulder-hillside"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 3,
    "par": 3,
    "distanceM": 206,
    "nameSv": "Saltstigen",
    "nameEn": "Salt Path",
    "tipSv": "Hål 3: par 3, 206 m, nedför från tee, 4 bunkrar.",
    "tipEn": "Hole 3: par 3, 206 m, downhill from the tee, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -206
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 38,
    "waypoints": [
      [
        0,
        0
      ],
      [
        0,
        -103
      ],
      [
        0,
        -206
      ]
    ],
    "teeElevation": 20.5,
    "greenElevation": 3.8,
    "hillAmplitude": 10.5,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 1.3,
        "z": -139.9,
        "rx": 9.2,
        "rz": 5.5,
        "rot": 0.63
      },
      {
        "x": -13.5,
        "z": -209.7,
        "rx": 5.3,
        "rz": 3.1,
        "rot": -1.41
      },
      {
        "x": -15.1,
        "z": -173.5,
        "rx": 7,
        "rz": 3.7,
        "rot": 1.54
      },
      {
        "x": -4.2,
        "z": -222.7,
        "rx": 5.4,
        "rz": 2.9,
        "rot": -0.21
      }
    ],
    "waterHazards": [
      {
        "x": 0,
        "z": -115,
        "rx": 48,
        "rz": 26,
        "rot": 0.12,
        "kind": "pond"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -278.7,
        "radius": 64,
        "height": 10.4
      }
    ],
    "features": [],
    "arch": {
      "zone": "coastal-cliff",
      "elevationStory": "terraced-step",
      "openness": 0.86,
      "rockOutcropDensity": 0.8,
      "fescueProminence": 0.52,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "peninsula-water",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 4,
    "par": 4,
    "distanceM": 366,
    "nameSv": "Vindskyddet",
    "nameEn": "The Windbreak",
    "tipSv": "Hål 4: par 4, 366 m, uppför till green, 6 bunkrar.",
    "tipEn": "Hole 4: par 4, 366 m, uphill to the green, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -365.5
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        44,
        -197.4
      ],
      [
        0,
        -365.5
      ]
    ],
    "teeElevation": 14.5,
    "greenElevation": 4.5,
    "hillAmplitude": 9.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -10.2,
        "z": -356.5,
        "rx": 7.3,
        "rz": 6.2,
        "rot": 1.18
      },
      {
        "x": -8,
        "z": -333.8,
        "rx": 3.9,
        "rz": 3,
        "rot": -0.16
      },
      {
        "x": -11.6,
        "z": -327.4,
        "rx": 5,
        "rz": 2.9,
        "rot": -0.39
      },
      {
        "x": -9,
        "z": -245,
        "rx": 5.5,
        "rz": 4.1,
        "rot": 0.63
      },
      {
        "x": -10.2,
        "z": -250.3,
        "rx": 4.1,
        "rz": 3.7,
        "rot": 0.54
      },
      {
        "x": -30,
        "z": -12.2,
        "rx": 12.4,
        "rz": 7.8,
        "rot": -0.23
      }
    ],
    "waterHazards": [
      {
        "x": 41.9,
        "z": -205.4,
        "rx": 46,
        "rz": 10,
        "rot": -0.2,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -426.7,
        "radius": 64,
        "height": 14.4
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      41.9,
      -205.4
    ],
    "arch": {
      "zone": "open-meadow",
      "elevationStory": "valley-bowl",
      "openness": 0.72,
      "rockOutcropDensity": 0.4,
      "fescueProminence": 0.74,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "creek-bridge",
        "estate-stone-wall",
        "wildflower-fescue-bank"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 5,
    "par": 5,
    "distanceM": 503,
    "nameSv": "Ormbunksdalen",
    "nameEn": "Fern Hollow",
    "tipSv": "Hål 5: par 5, 503 m, dogleg vänster, uppför till green, 6 bunkrar.",
    "tipEn": "Hole 5: par 5, 503 m, dogleg left, uphill to the green, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -455.1
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        86,
        -218.4
      ],
      [
        0,
        -455.1
      ]
    ],
    "teeElevation": 4.2,
    "greenElevation": 16.5,
    "hillAmplitude": 11.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 13.7,
        "z": -444.2,
        "rx": 8.4,
        "rz": 7.6,
        "rot": 0.71
      },
      {
        "x": 72.7,
        "z": -182.7,
        "rx": 11.7,
        "rz": 6,
        "rot": -1.37
      },
      {
        "x": 87.9,
        "z": -218.2,
        "rx": 9.1,
        "rz": 5.1,
        "rot": -1.4
      },
      {
        "x": -7.2,
        "z": -438.7,
        "rx": 8.9,
        "rz": 4.9,
        "rot": 0.84
      },
      {
        "x": 128.2,
        "z": -212.6,
        "rx": 6.3,
        "rz": 4.2,
        "rot": -1.37
      },
      {
        "x": 129.1,
        "z": -167,
        "rx": 6.9,
        "rz": 3.8,
        "rot": -1.41
      }
    ],
    "waterHazards": [],
    "features": [],
    "strategicTrees": [
      {
        "x": 69.6,
        "z": -217.3,
        "height": 19,
        "kind": "pine",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.4,
      "rockOutcropDensity": 0.74,
      "fescueProminence": 0.6,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "hero-sentinel-tree",
        "green-terrace-wall"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 6,
    "par": 4,
    "distanceM": 388,
    "nameSv": "Fårstigen",
    "nameEn": "Sheep Track",
    "tipSv": "Hål 6: par 4, 388 m, nedför från tee, 5 bunkrar.",
    "tipEn": "Hole 6: par 4, 388 m, downhill from the tee, 5 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -388
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -46,
        -201.8
      ],
      [
        0,
        -388
      ]
    ],
    "teeElevation": 17,
    "greenElevation": 4,
    "hillAmplitude": 9.6,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -15,
        "z": -378.7,
        "rx": 8.3,
        "rz": 7.4,
        "rot": 1.36
      },
      {
        "x": 21.8,
        "z": -9.6,
        "rx": 10,
        "rz": 5.5,
        "rot": 0.34
      },
      {
        "x": 27,
        "z": -244.2,
        "rx": 10.3,
        "rz": 6.2,
        "rot": 1.42
      },
      {
        "x": 25.9,
        "z": -290.4,
        "rx": 9.7,
        "rz": 5.5,
        "rot": -1.39
      },
      {
        "x": 41.7,
        "z": -21.5,
        "rx": 7.3,
        "rz": 6.6,
        "rot": 0.21
      }
    ],
    "waterHazards": [],
    "features": [],
    "arch": {
      "zone": "resort-parkland",
      "elevationStory": "ridge-drop",
      "openness": 0.44,
      "rockOutcropDensity": 0.35,
      "fescueProminence": 0.65,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "stone-wall-tee",
        "flagstone-walkway"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 7,
    "par": 4,
    "distanceM": 346,
    "nameSv": "Stentrappan",
    "nameEn": "Stone Steps",
    "tipSv": "Hål 7: par 4, 346 m, nedför från tee, 6 bunkrar.",
    "tipEn": "Hole 7: par 4, 346 m, downhill from the tee, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -337.1
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        48,
        -175.3
      ],
      [
        0,
        -337.1
      ]
    ],
    "teeElevation": 21,
    "greenElevation": 3.5,
    "hillAmplitude": 11.4,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 10.7,
        "z": -313.5,
        "rx": 12,
        "rz": 12,
        "rot": -0.62
      },
      {
        "x": 14.3,
        "z": -325.9,
        "rx": 6.6,
        "rz": 5.3,
        "rot": 1.09
      },
      {
        "x": 23.2,
        "z": -28.1,
        "rx": 7.5,
        "rz": 4.7,
        "rot": 1.5
      },
      {
        "x": -10.9,
        "z": -350.3,
        "rx": 8.2,
        "rz": 4.5,
        "rot": -0.5
      },
      {
        "x": 9.8,
        "z": -228.4,
        "rx": 4.7,
        "rz": 4,
        "rot": -1.43
      },
      {
        "x": 53.6,
        "z": -41.2,
        "rx": 10.3,
        "rz": 6.5,
        "rot": 0.54
      }
    ],
    "waterHazards": [
      {
        "x": 14,
        "z": -268,
        "rx": 36,
        "rz": 18,
        "rot": 0.15,
        "kind": "pond"
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 34.3,
        "z": -169,
        "height": 18,
        "kind": "cypress",
        "role": "split-fairway"
      }
    ],
    "arch": {
      "zone": "coastal-cliff",
      "elevationStory": "terraced-step",
      "openness": 0.8,
      "rockOutcropDensity": 0.75,
      "fescueProminence": 0.58,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "hero-sentinel-tree",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 8,
    "par": 3,
    "distanceM": 181,
    "nameSv": "Tallvakten",
    "nameEn": "Pine Watch",
    "tipSv": "Hål 8: par 3, 181 m, nedför från tee, havet till höger, 5 bunkrar.",
    "tipEn": "Hole 8: par 3, 181 m, downhill from the tee, the sea on the right, 5 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -181.3
    ],
    "greenRadius": 10.4,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        0,
        -90.65
      ],
      [
        0,
        -181.3
      ]
    ],
    "teeElevation": 16.5,
    "greenElevation": 4.2,
    "hillAmplitude": 9.5,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -6.1,
        "z": -188.1,
        "rx": 2.4,
        "rz": 2.2,
        "rot": 0.78
      },
      {
        "x": 10.3,
        "z": -165.8,
        "rx": 10.8,
        "rz": 10.8,
        "rot": -0.96
      },
      {
        "x": -2.8,
        "z": -191.8,
        "rx": 3.6,
        "rz": 2.5,
        "rot": 1.5
      },
      {
        "x": -21.9,
        "z": -173.7,
        "rx": 4.4,
        "rz": 2.3,
        "rot": -1.53
      },
      {
        "x": 4.6,
        "z": -203.2,
        "rx": 5.7,
        "rz": 2.3,
        "rot": -0.69
      }
    ],
    "waterHazards": [
      {
        "x": 67.7,
        "z": -99.7,
        "rx": 38,
        "rz": 105.1,
        "rot": 0,
        "kind": "bay"
      },
      {
        "x": 4,
        "z": -102,
        "rx": 44,
        "rz": 24,
        "rot": -0.08,
        "kind": "pond"
      }
    ],
    "features": [],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "ridge-drop",
      "openness": 0.76,
      "rockOutcropDensity": 0.6,
      "fescueProminence": 0.55,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "peninsula-water",
        "terraced-tees"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 9,
    "par": 5,
    "distanceM": 520,
    "nameSv": "Bränningen",
    "nameEn": "The Breakers",
    "tipSv": "Hål 9: par 5, 520 m, dogleg höger, uppför till green, havet till höger, 6 bunkrar.",
    "tipEn": "Hole 9: par 5, 520 m, dogleg right, uphill to the green, the sea on the right, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -492
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -48,
        -172.2
      ],
      [
        -64,
        -334.6
      ],
      [
        0,
        -492
      ]
    ],
    "teeElevation": 4.5,
    "greenElevation": 17.2,
    "hillAmplitude": 11.8,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -19,
        "z": -485.1,
        "rx": 11.6,
        "rz": 5,
        "rot": 1.23
      },
      {
        "x": 15.3,
        "z": -489.5,
        "rx": 9.4,
        "rz": 6,
        "rot": -0.94
      },
      {
        "x": -20.4,
        "z": 9.3,
        "rx": 7.4,
        "rz": 3,
        "rot": 0.93
      },
      {
        "x": -37.1,
        "z": -8.9,
        "rx": 5.1,
        "rz": 2.3,
        "rot": 0.97
      },
      {
        "x": -46.3,
        "z": -9.1,
        "rx": 4.5,
        "rz": 2.4,
        "rot": 0.09
      },
      {
        "x": -97.7,
        "z": -177.8,
        "rx": 12.1,
        "rz": 10.8,
        "rot": 1.18
      }
    ],
    "waterHazards": [
      {
        "x": 65.3,
        "z": -270.6,
        "rx": 38,
        "rz": 285.4,
        "rot": 0,
        "kind": "bay"
      },
      {
        "x": -50.1,
        "z": -368.7,
        "rx": 50,
        "rz": 11,
        "rot": 0.24,
        "kind": "stream"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -564.7,
        "radius": 64,
        "height": 11.2
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      -50.1,
      -368.7
    ],
    "arch": {
      "zone": "resort-parkland",
      "elevationStory": "amphitheater-climb",
      "openness": 0.7,
      "rockOutcropDensity": 0.45,
      "fescueProminence": 0.6,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "clubhouse-lodge",
        "creek-bridge",
        "flagstone-walkway",
        "estate-stone-wall"
      ],
      "clubhouseSide": "left",
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 10,
    "par": 4,
    "distanceM": 401,
    "nameSv": "Fyrblicken",
    "nameEn": "Lighthouse View",
    "tipSv": "Hål 10: par 4, 401 m, dogleg vänster, uppför till green, 4 bunkrar.",
    "tipEn": "Hole 10: par 4, 401 m, dogleg left, uphill to the green, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -368.7
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        72,
        -199.1
      ],
      [
        0,
        -368.7
      ]
    ],
    "teeElevation": 4,
    "greenElevation": 14.8,
    "hillAmplitude": 10.2,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": 12,
        "z": -372.3,
        "rx": 10.9,
        "rz": 6.1,
        "rot": 1.12
      },
      {
        "x": -6.8,
        "z": -353.5,
        "rx": 8.2,
        "rz": 7.2,
        "rot": -1.51
      },
      {
        "x": 76.9,
        "z": -252.9,
        "rx": 10,
        "rz": 6.2,
        "rot": 1.19
      },
      {
        "x": -17.2,
        "z": -366.7,
        "rx": 6.7,
        "rz": 5,
        "rot": 1.09
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 0,
        "z": -444.2,
        "radius": 64,
        "height": 19.2
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 54,
        "z": -193.6,
        "height": 19,
        "kind": "pine",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "rolling-crest",
      "openness": 0.42,
      "rockOutcropDensity": 0.76,
      "fescueProminence": 0.64,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "hero-sentinel-tree",
        "boulder-hillside"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 11,
    "par": 5,
    "distanceM": 523,
    "nameSv": "Tistelbacken",
    "nameEn": "Thistle Hill",
    "tipSv": "Hål 11: par 5, 523 m, nedför från tee, 5 bunkrar.",
    "tipEn": "Hole 11: par 5, 523 m, downhill from the tee, 5 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -522
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 38,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -46,
        -229.7
      ],
      [
        26,
        -396.7
      ],
      [
        0,
        -522
      ]
    ],
    "teeElevation": 18,
    "greenElevation": 4.8,
    "hillAmplitude": 10.6,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -9,
        "z": -501.3,
        "rx": 5.5,
        "rz": 4.2,
        "rot": -0.23
      },
      {
        "x": -6.9,
        "z": -458.5,
        "rx": 9.5,
        "rz": 5,
        "rot": -0.17
      },
      {
        "x": 13.9,
        "z": -512.3,
        "rx": 11.3,
        "rz": 11.2,
        "rot": 1.53
      },
      {
        "x": -5.9,
        "z": -231.6,
        "rx": 7.7,
        "rz": 6.2,
        "rot": 1.12
      },
      {
        "x": -10,
        "z": -314.4,
        "rx": 9.1,
        "rz": 5,
        "rot": -1.27
      }
    ],
    "waterHazards": [],
    "mounds": [
      {
        "x": 0,
        "z": -597.5,
        "radius": 64,
        "height": 11.2
      }
    ],
    "features": [],
    "arch": {
      "zone": "open-meadow",
      "elevationStory": "ridge-drop",
      "openness": 0.74,
      "rockOutcropDensity": 0.3,
      "fescueProminence": 0.78,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "wildflower-fescue-bank",
        "estate-stone-wall",
        "split-rail-fence"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 12,
    "par": 4,
    "distanceM": 400,
    "nameSv": "Hägern",
    "nameEn": "The Heron",
    "tipSv": "Hål 12: par 4, 400 m, dogleg höger, nedför från tee, 8 bunkrar.",
    "tipEn": "Hole 12: par 4, 400 m, dogleg right, downhill from the tee, 8 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -391.3
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 37,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -48,
        -219.1
      ],
      [
        0,
        -391.3
      ]
    ],
    "teeElevation": 16.5,
    "greenElevation": 3.5,
    "hillAmplitude": 10.4,
    "waterLevel": -0.8,
    "bunkers": [
      {
        "x": -35.6,
        "z": -228.2,
        "rx": 4.8,
        "rz": 2.6,
        "rot": -0.17
      },
      {
        "x": -15.3,
        "z": -373.4,
        "rx": 4.9,
        "rz": 4.3,
        "rot": -1.33
      },
      {
        "x": -35.3,
        "z": -206.6,
        "rx": 7.2,
        "rz": 4.1,
        "rot": -0.71
      },
      {
        "x": 14.8,
        "z": -377.6,
        "rx": 10.3,
        "rz": 6.3,
        "rot": -1.11
      },
      {
        "x": -59,
        "z": -290.1,
        "rx": 10.9,
        "rz": 6.6,
        "rot": 1.5
      },
      {
        "x": 38.7,
        "z": -115.9,
        "rx": 5.3,
        "rz": 4.5,
        "rot": -1.42
      },
      {
        "x": -60.7,
        "z": -41.5,
        "rx": 11.3,
        "rz": 6,
        "rot": 0.49
      },
      {
        "x": 26,
        "z": -280.7,
        "rx": 7.8,
        "rz": 4.3,
        "rot": -0.49
      }
    ],
    "waterHazards": [
      {
        "x": -41.1,
        "z": -243.8,
        "rx": 46,
        "rz": 10,
        "rot": -0.18,
        "kind": "stream"
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      -41.1,
      -243.8
    ],
    "strategicTrees": [
      {
        "x": -29.7,
        "z": -181.1,
        "height": 18,
        "kind": "cypress",
        "role": "split-fairway"
      }
    ],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "valley-bowl",
      "openness": 0.44,
      "rockOutcropDensity": 0.4,
      "fescueProminence": 0.6,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "creek-bridge",
        "hero-sentinel-tree",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 13,
    "par": 4,
    "distanceM": 345,
    "nameSv": "Lotsens Utkik",
    "nameEn": "Pilot's Lookout",
    "tipSv": "Hål 13: par 4, 345 m, havet till vänster, 6 bunkrar.",
    "tipEn": "Hole 13: par 4, 345 m, the sea on the left, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -344.1
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        42,
        -178.9
      ],
      [
        0,
        -344.1
      ]
    ],
    "teeElevation": 14,
    "greenElevation": 4.5,
    "hillAmplitude": 9.8,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -8.4,
        "z": -196.8,
        "rx": 12.2,
        "rz": 6.3,
        "rot": -0.32
      },
      {
        "x": -5.8,
        "z": -357.8,
        "rx": 9.8,
        "rz": 2.6,
        "rot": -0.33
      },
      {
        "x": 4.8,
        "z": -238.8,
        "rx": 6.1,
        "rz": 3.3,
        "rot": 1.46
      },
      {
        "x": 20.5,
        "z": -309.7,
        "rx": 7.5,
        "rz": 4.8,
        "rot": 1.39
      },
      {
        "x": 24.2,
        "z": -288.9,
        "rx": 5.5,
        "rz": 4.3,
        "rot": -1.55
      },
      {
        "x": 26.1,
        "z": -259.9,
        "rx": 9.9,
        "rz": 9.9,
        "rot": 1.03
      }
    ],
    "waterHazards": [
      {
        "x": -67.7,
        "z": -189.3,
        "rx": 38,
        "rz": 199.6,
        "rot": 0,
        "kind": "bay"
      },
      {
        "x": 6,
        "z": -272,
        "rx": 38,
        "rz": 18,
        "rot": 0.1,
        "kind": "pond"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -419.6,
        "radius": 64,
        "height": 12.8
      }
    ],
    "features": [],
    "arch": {
      "zone": "coastal-cliff",
      "elevationStory": "lakeside-level",
      "openness": 0.84,
      "rockOutcropDensity": 0.72,
      "fescueProminence": 0.56,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "peninsula-water",
        "stone-wall-tee"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 14,
    "par": 3,
    "distanceM": 193,
    "nameSv": "Klippsprånget",
    "nameEn": "The Leap",
    "tipSv": "Hål 14: par 3, 193 m, havet till vänster, 4 bunkrar.",
    "tipEn": "Hole 14: par 3, 193 m, the sea on the left, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -193
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        0,
        -96.5
      ],
      [
        0,
        -193
      ]
    ],
    "teeElevation": 4.2,
    "greenElevation": 15.5,
    "hillAmplitude": 10,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -4.9,
        "z": -177.3,
        "rx": 6.5,
        "rz": 4.3,
        "rot": 1.39
      },
      {
        "x": -12.4,
        "z": -200.6,
        "rx": 3.2,
        "rz": 2.5,
        "rot": 1.46
      },
      {
        "x": -27.1,
        "z": -16.2,
        "rx": 9.8,
        "rz": 2.6,
        "rot": 0.11
      },
      {
        "x": -38.3,
        "z": -1.7,
        "rx": 9,
        "rz": 2.7,
        "rot": -1.33
      }
    ],
    "waterHazards": [
      {
        "x": -65.3,
        "z": -106.1,
        "rx": 38,
        "rz": 111.9,
        "rot": 0,
        "kind": "bay"
      }
    ],
    "features": [],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.4,
      "rockOutcropDensity": 0.8,
      "fescueProminence": 0.58,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "green-terrace-wall",
        "terraced-tees"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 15,
    "par": 5,
    "distanceM": 529,
    "nameSv": "Sälviken",
    "nameEn": "Seal Bay",
    "tipSv": "Hål 15: par 5, 529 m, nedför från tee, havet till vänster, 6 bunkrar.",
    "tipEn": "Hole 15: par 5, 529 m, downhill from the tee, the sea on the left, 6 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -528.7
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 38,
    "waypoints": [
      [
        0,
        0
      ],
      [
        -54,
        -253.8
      ],
      [
        -24,
        -401.8
      ],
      [
        0,
        -528.7
      ]
    ],
    "teeElevation": 22.5,
    "greenElevation": 4.2,
    "hillAmplitude": 12.2,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -12.8,
        "z": -520.5,
        "rx": 7,
        "rz": 3.6,
        "rot": 0.93
      },
      {
        "x": -14.6,
        "z": -514.6,
        "rx": 6.9,
        "rz": 4.5,
        "rot": 1.36
      },
      {
        "x": 16.9,
        "z": -526.5,
        "rx": 9.7,
        "rz": 4.3,
        "rot": 1.24
      },
      {
        "x": 20.4,
        "z": -295.5,
        "rx": 10.8,
        "rz": 5.9,
        "rot": 0.8
      },
      {
        "x": 20.3,
        "z": -276.3,
        "rx": 11.3,
        "rz": 8.1,
        "rot": 1.31
      },
      {
        "x": 40.5,
        "z": -430.2,
        "rx": 11.6,
        "rz": 5.8,
        "rot": 1.39
      }
    ],
    "waterHazards": [
      {
        "x": -74.4,
        "z": -290.8,
        "rx": 38,
        "rz": 306.7,
        "rot": 0,
        "kind": "bay"
      },
      {
        "x": -32.6,
        "z": -359.1,
        "rx": 52,
        "rz": 11,
        "rot": 0.22,
        "kind": "stream"
      }
    ],
    "features": [],
    "hasBridge": true,
    "bridgePos": [
      -32.6,
      -359.1
    ],
    "arch": {
      "zone": "coastal-cliff",
      "elevationStory": "ridge-drop",
      "openness": 0.86,
      "rockOutcropDensity": 0.78,
      "fescueProminence": 0.62,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "creek-bridge",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 16,
    "par": 3,
    "distanceM": 127,
    "nameSv": "Tidvattnet",
    "nameEn": "The Tide",
    "tipSv": "Hål 16: par 3, 127 m, havet till vänster, 4 bunkrar.",
    "tipEn": "Hole 16: par 3, 127 m, the sea on the left, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -126.9
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 26,
    "waypoints": [
      [
        0,
        0
      ],
      [
        0,
        -63.45
      ],
      [
        0,
        -126.9
      ]
    ],
    "teeElevation": 15.5,
    "greenElevation": 4.5,
    "hillAmplitude": 9,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": -6,
        "z": -106,
        "rx": 10.3,
        "rz": 6.8,
        "rot": 0.94
      },
      {
        "x": -14.2,
        "z": -125.6,
        "rx": 3.5,
        "rz": 2.5,
        "rot": 1.3
      },
      {
        "x": -10.5,
        "z": -140.4,
        "rx": 6.1,
        "rz": 2.8,
        "rot": -0.95
      },
      {
        "x": 7.3,
        "z": -148.2,
        "rx": 4.6,
        "rz": 2.7,
        "rot": 0.11
      }
    ],
    "waterHazards": [
      {
        "x": -79.3,
        "z": -69.8,
        "rx": 38,
        "rz": 73.6,
        "rot": 0,
        "kind": "bay"
      },
      {
        "x": 0,
        "z": -74,
        "rx": 42,
        "rz": 20,
        "rot": 0,
        "kind": "pond"
      }
    ],
    "features": [],
    "arch": {
      "zone": "mirror-lake",
      "elevationStory": "valley-bowl",
      "openness": 0.8,
      "rockOutcropDensity": 0.68,
      "fescueProminence": 0.5,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "peninsula-water",
        "timber-boardwalk"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 17,
    "par": 4,
    "distanceM": 438,
    "nameSv": "Bärnstenen",
    "nameEn": "Amber Stone",
    "tipSv": "Hål 17: par 4, 438 m, dogleg vänster, uppför till green, havet till vänster, 4 bunkrar.",
    "tipEn": "Hole 17: par 4, 438 m, dogleg left, uphill to the green, the sea on the left, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -423.7
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 28,
    "waypoints": [
      [
        0,
        0
      ],
      [
        58,
        -220.3
      ],
      [
        0,
        -423.7
      ]
    ],
    "teeElevation": 4.5,
    "greenElevation": 19.2,
    "hillAmplitude": 11.8,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": 27,
        "z": -375.2,
        "rx": 11.1,
        "rz": 3.7,
        "rot": 0.31
      },
      {
        "x": -13,
        "z": -415.6,
        "rx": 10.7,
        "rz": 6.1,
        "rot": 0.82
      },
      {
        "x": 5.6,
        "z": -439.6,
        "rx": 6.8,
        "rz": 3.7,
        "rot": -0.25
      },
      {
        "x": 33.9,
        "z": 12.4,
        "rx": 11.3,
        "rz": 7.5,
        "rot": -1.06
      }
    ],
    "waterHazards": [
      {
        "x": -68.8,
        "z": -233,
        "rx": 38,
        "rz": 245.8,
        "rot": 0,
        "kind": "bay"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -499.2,
        "radius": 64,
        "height": 13.6
      }
    ],
    "features": [],
    "strategicTrees": [
      {
        "x": 41.9,
        "z": -212.4,
        "height": 19,
        "kind": "pine",
        "role": "dogleg-elbow"
      }
    ],
    "arch": {
      "zone": "granite-ridge",
      "elevationStory": "amphitheater-climb",
      "openness": 0.42,
      "rockOutcropDensity": 0.82,
      "fescueProminence": 0.6,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "granite-outcrops",
        "hero-sentinel-tree",
        "green-terrace-wall"
      ],
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  },
  {
    "holeNumber": 18,
    "par": 4,
    "distanceM": 458,
    "nameSv": "Hemseglingen",
    "nameEn": "Sailing Home",
    "tipSv": "Hål 18: par 4, 458 m, nedför från tee, havet till vänster, 4 bunkrar.",
    "tipEn": "Hole 18: par 4, 458 m, downhill from the tee, the sea on the left, 4 bunkers.",
    "teePos": [
      0,
      0
    ],
    "greenPos": [
      0,
      -450.9
    ],
    "greenRadius": 9.5,
    "fairwayWidth": 38,
    "waypoints": [
      [
        0,
        0
      ],
      [
        46,
        -243.5
      ],
      [
        0,
        -450.9
      ]
    ],
    "teeElevation": 18.5,
    "greenElevation": 4.5,
    "hillAmplitude": 11.4,
    "waterLevel": -1.4,
    "coastal": true,
    "bunkers": [
      {
        "x": 1.6,
        "z": -48.3,
        "rx": 6.2,
        "rz": 3.4,
        "rot": 1.08
      },
      {
        "x": 38.9,
        "z": -361.3,
        "rx": 6.1,
        "rz": 4.2,
        "rot": -0.21
      },
      {
        "x": -22,
        "z": -18.6,
        "rx": 11.4,
        "rz": 6.5,
        "rot": -1.01
      },
      {
        "x": -21.6,
        "z": -52,
        "rx": 11,
        "rz": 6.2,
        "rot": -1
      }
    ],
    "waterHazards": [
      {
        "x": -67,
        "z": -248,
        "rx": 38,
        "rz": 261.5,
        "rot": 0,
        "kind": "bay"
      },
      {
        "x": 4,
        "z": -365,
        "rx": 40,
        "rz": 20,
        "rot": -0.14,
        "kind": "pond"
      }
    ],
    "mounds": [
      {
        "x": 0,
        "z": -515.4,
        "radius": 64,
        "height": 12.8
      }
    ],
    "features": [],
    "arch": {
      "zone": "resort-parkland",
      "elevationStory": "ridge-drop",
      "openness": 0.76,
      "rockOutcropDensity": 0.65,
      "fescueProminence": 0.6,
      "bunkerStyle": "pot-revetted",
      "waterShoreline": "rock-ledge",
      "signatureFeatures": [
        "clubhouse-lodge",
        "granite-outcrops",
        "flagstone-walkway",
        "estate-stone-wall"
      ],
      "clubhouseSide": "behind-green",
      "mountainBackdrop": 0.45,
      "autumnAccent": 0.15
    }
  }
];
