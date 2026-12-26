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
  "nameEn": "The Old Heath",
  "nameSv": "Gamla Heden",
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
    "nameSv": "Ljungporten",
    "nameEn": "Heather Gate",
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
        14,
        -193.5
      ],
      [
        0,
        -386.9
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.5,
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
    "features": []
  },
  {
    "holeNumber": 2,
    "par": 3,
    "distanceM": 140,
    "nameSv": "Lärkan",
    "nameEn": "The Lark",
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
        -70
      ],
      [
        0,
        -140.2
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 5.9,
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
    "waterHazards": [],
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
    "features": []
  },
  {
    "holeNumber": 3,
    "par": 4,
    "distanceM": 272,
    "nameSv": "Torvmossen",
    "nameEn": "Peat Moss",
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
        -13.4,
        -135.1
      ],
      [
        0,
        -270.3
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 5.1,
    "hillAmplitude": 5.6,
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
    "features": []
  },
  {
    "holeNumber": 4,
    "par": 4,
    "distanceM": 357,
    "nameSv": "Kvarnvallen",
    "nameEn": "Mill Bank",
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
        -9.1,
        -178.1
      ],
      [
        0,
        -356.3
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 5.1,
    "hillAmplitude": 5.6,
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
    "waterHazards": [],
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
    "features": []
  },
  {
    "holeNumber": 5,
    "par": 5,
    "distanceM": 442,
    "nameSv": "Hareskuttet",
    "nameEn": "Hare's Leap",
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
        -19.9,
        -220.1
      ],
      [
        0,
        -440.2
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.5,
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
    "features": []
  },
  {
    "holeNumber": 6,
    "par": 4,
    "distanceM": 381,
    "nameSv": "Långa Muren",
    "nameEn": "The Long Wall",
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
        -17.1,
        -189.9
      ],
      [
        0,
        -379.9
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.9,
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
    "features": []
  },
  {
    "holeNumber": 7,
    "par": 4,
    "distanceM": 353,
    "nameSv": "Blåklockan",
    "nameEn": "Bluebell",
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
        -10.4,
        -176
      ],
      [
        0,
        -351.9
      ]
    ],
    "teeElevation": 4.3,
    "greenElevation": 2.8,
    "hillAmplitude": 5.2,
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
    "features": []
  },
  {
    "holeNumber": 8,
    "par": 4,
    "distanceM": 363,
    "nameSv": "Vadstället",
    "nameEn": "The Ford",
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
        -15.6,
        -180.6
      ],
      [
        0,
        -361.4
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.5,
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
    "features": []
  },
  {
    "holeNumber": 9,
    "par": 4,
    "distanceM": 359,
    "nameSv": "Kråkboet",
    "nameEn": "Crow's Nest",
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
        9.9,
        -179.1
      ],
      [
        0,
        -358.2
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 4.3,
    "hillAmplitude": 5.9,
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
    "features": []
  },
  {
    "holeNumber": 10,
    "par": 4,
    "distanceM": 302,
    "nameSv": "Sandrevet",
    "nameEn": "Sand Ridge",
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
        16.2,
        -159.7
      ],
      [
        0,
        -300.2
      ]
    ],
    "teeElevation": 3.6,
    "greenElevation": 2.8,
    "hillAmplitude": 4.9,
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
    "features": []
  },
  {
    "holeNumber": 11,
    "par": 4,
    "distanceM": 406,
    "nameSv": "Ginstsnåret",
    "nameEn": "Gorse Thicket",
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
        8.2,
        -283.9
      ],
      [
        0,
        -406.1
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.5,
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
    "features": []
  },
  {
    "holeNumber": 12,
    "par": 4,
    "distanceM": 391,
    "nameSv": "Herdens Sten",
    "nameEn": "Shepherd's Stone",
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
        -16.5,
        -194.5
      ],
      [
        0,
        -389.2
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.9,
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
    "features": []
  },
  {
    "holeNumber": 13,
    "par": 4,
    "distanceM": 455,
    "nameSv": "Vipan",
    "nameEn": "The Lapwing",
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
        9.6,
        -311
      ],
      [
        0,
        -454.6
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 3.6,
    "hillAmplitude": 4.9,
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
    "features": []
  },
  {
    "holeNumber": 14,
    "par": 5,
    "distanceM": 448,
    "nameSv": "Dimbanken",
    "nameEn": "Mist Bank",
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
        8.5,
        -300.6
      ],
      [
        0,
        -448
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 3.6,
    "hillAmplitude": 4.9,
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
    "features": []
  },
  {
    "holeNumber": 15,
    "par": 4,
    "distanceM": 406,
    "nameSv": "Tranbärskärret",
    "nameEn": "Cranberry Bog",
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
        12.6,
        -202.3
      ],
      [
        0,
        -404.8
      ]
    ],
    "teeElevation": 3.6,
    "greenElevation": 2.8,
    "hillAmplitude": 4.9,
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
    "waterHazards": [],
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
    "features": []
  },
  {
    "holeNumber": 16,
    "par": 4,
    "distanceM": 378,
    "nameSv": "Den Tysta",
    "nameEn": "The Quiet One",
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
        34.7,
        -276.5
      ],
      [
        0,
        -369.1
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.5,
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
    "features": []
  },
  {
    "holeNumber": 17,
    "par": 3,
    "distanceM": 185,
    "nameSv": "Vindflöjeln",
    "nameEn": "Weather Vane",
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
        -92.6
      ],
      [
        0,
        -185.1
      ]
    ],
    "teeElevation": 2.8,
    "greenElevation": 2.8,
    "hillAmplitude": 4.5,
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
    "waterHazards": [],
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
    "features": []
  },
  {
    "holeNumber": 18,
    "par": 4,
    "distanceM": 298,
    "nameSv": "Kvällsklockan",
    "nameEn": "Evening Bell",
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
        18.4,
        -148.1
      ],
      [
        0,
        -296.1
      ]
    ],
    "teeElevation": 3.6,
    "greenElevation": 2.8,
    "hillAmplitude": 4.9,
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
    "features": []
  }
];
